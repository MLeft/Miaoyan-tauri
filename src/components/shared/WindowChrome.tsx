import { getCurrentWindow } from '@tauri-apps/api/window';

export const IS_MAC = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent || '');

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
      <button type="button" className="traffic zoom" aria-label="缩放" title="缩放" onClick={() => void getCurrentWindow().toggleMaximize()} />
    </div>
  );
}

export function WindowsCaptionButtons() {
  if (IS_MAC) return null;
  return (
    <div className="window-captions">
      <button type="button" className="window-caption" aria-label="最小化" title="最小化" onClick={() => void getCurrentWindow().minimize()}>
        <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1"><path d="M1 5h8" /></svg>
      </button>
      <button type="button" className="window-caption" aria-label="最大化" title="最大化" onClick={() => void getCurrentWindow().toggleMaximize()}>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1"><rect x="1.5" y="1.5" width="7" height="7" /></svg>
      </button>
      <button type="button" className="window-caption close" aria-label="关闭" title="关闭" onClick={() => void getCurrentWindow().close()}>
        <svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1"><path d="M1 1l8 8M9 1L1 9" /></svg>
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
  const drag = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('button')) return;
    void getCurrentWindow().startDragging();
  };
  return (
    <header className="app-titlebar frameless-bar" onMouseDown={drag}>
      <MacTrafficLights />
      <BrandLockup />
      {!IS_MAC && <span className="frameless-spacer" />}
      <div className="app-doc-title">{title || 'MiaoYan'}</div>
      <div className="frameless-drag" data-tauri-drag-region onMouseDown={drag} />
      <WindowsCaptionButtons />
    </header>
  );
}