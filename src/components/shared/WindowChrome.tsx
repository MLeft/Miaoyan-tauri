import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');

/** Explicit maximize/unmaximize avoids toggleMaximize getting stuck when the
 * OS reports a maximized window from a native gesture or snap layout. */
export async function toggleWindowMaximize(): Promise<void> {
  const win = getCurrentWindow();
  try {
    if (await win.isMaximized()) await win.unmaximize();
    else await win.maximize();
  } catch {
    await win.toggleMaximize().catch(() => {});
  }
}

/** Drag the frameless window, but leave a short window for a double-click to
 * toggle maximize instead of being swallowed by the OS move loop. */
export function useWindowDrag() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);
  const clear = () => {
    pending.current = false;
    if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
  };
  useEffect(() => clear, []);
  return {
    onMouseDown: (event: ReactMouseEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest('button') || event.detail > 1) return;
      clear();
      pending.current = true;
      timer.current = setTimeout(() => {
        if (pending.current) { pending.current = false; void getCurrentWindow().startDragging(); }
      }, 140);
    },
    onMouseUp: clear,
    onMouseLeave: clear,
    onDoubleClick: (event: ReactMouseEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest('button')) return;
      clear();
      void toggleWindowMaximize();
    },
  };
}

export function BrandLockup() {
  return (
    <div className="brand-lockup" aria-label="妙言 MiaoYan">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 7h.01" />
        <path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20" />
        <path d="m20 7 2 .5-2 .5" />
        <path d="M10 18v3" />
        <path d="M14 17.75V21" />
        <path d="M7 18a6 6 0 0 0 3.84-10.61" />
      </svg>
      <span className="brand-wordmark">妙言</span>
    </div>
  );
}

export function MacTrafficLights() {
  if (!IS_MAC) return null;
  return (
    <div className="mac-traffic-lights">
      <button type="button" className="traffic close" aria-label="关闭" title="关闭" onClick={() => void getCurrentWindow().close()} />
      <button type="button" className="traffic min" aria-label="最小化" title="最小化" onClick={() => void getCurrentWindow().minimize()} />
      <button type="button" className="traffic zoom" aria-label="缩放" title="缩放" onClick={() => void toggleWindowMaximize()} />
    </div>
  );
}

type CaptionIconKind = 'minimize' | 'maximize' | 'restore' | 'close';

/** One icon set for the frameless window controls, drawn on the same 24px
 * Lucide-style grid as the toolbar so the caption row does not read as a
 * different, miniaturized widget family. */
function CaptionIcon({ kind }: { kind: CaptionIconKind }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (kind === 'minimize') return <svg {...common}><path d="M5 12h14" /></svg>;
  if (kind === 'maximize') return <svg {...common}><rect x="4" y="4" width="16" height="16" rx="1.5" /></svg>;
  if (kind === 'restore') return <svg {...common}><path d="M8.5 4H20v11.5" /><rect x="4" y="8.5" width="11.5" height="11.5" rx="1.5" /></svg>;
  return <svg {...common}><path d="M6 6l12 12M18 6 6 18" /></svg>;
}

export function WindowsCaptionButtons() {
  if (IS_MAC) return null;
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const win = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const sync = async () => {
      try { const value = await win.isMaximized(); if (!disposed) setMaximized(value); } catch { /* ignore */ }
    };
    void sync();
    void win.onResized(() => { void sync(); }).then(stop => { if (disposed) stop(); else unlisten = stop; }).catch(() => {});
    return () => { disposed = true; unlisten?.(); };
  }, []);
  return (
    <div className="window-captions">
      <span className="window-caption-divider" aria-hidden="true" />
      <button type="button" className="window-caption" aria-label="最小化" title="最小化" onClick={() => void getCurrentWindow().minimize()}>
        <CaptionIcon kind="minimize" />
      </button>
      <button type="button" className={`window-caption${maximized ? ' restore' : ''}`} aria-label={maximized ? '还原' : '最大化'} title={maximized ? '还原' : '最大化'} onClick={() => void toggleWindowMaximize()}>
        <CaptionIcon kind={maximized ? 'restore' : 'maximize'} />
      </button>
      <button type="button" className="window-caption close" aria-label="关闭" title="关闭" onClick={() => void getCurrentWindow().close()}>
        <CaptionIcon kind="close" />
      </button>
    </div>
  );
}

const DIRECTIONS = ['North', 'South', 'East', 'West', 'NorthEast', 'NorthWest', 'SouthEast', 'SouthWest'] as const;

export function WindowResizeHandles() {
  return (
    <>
      {DIRECTIONS.map(direction => (
        <div
          key={direction}
          className={`resize-handle resize-${direction.toLowerCase()}`}
          onPointerDown={(event) => {
            event.preventDefault();
            void getCurrentWindow().startResizeDragging(direction);
          }}
        />
      ))}
    </>
  );
}

export function FramelessBar({ title }: { title?: string }) {
  const drag = useWindowDrag();
  return (
    <header className="app-titlebar frameless-bar" {...drag}>
      <MacTrafficLights />
      <BrandLockup />
      {!IS_MAC && <span className="frameless-spacer" />}
      <div className="app-doc-title">{title || 'MiaoYan'}</div>
      <div className="frameless-drag" />
      <WindowsCaptionButtons />
    </header>
  );
}