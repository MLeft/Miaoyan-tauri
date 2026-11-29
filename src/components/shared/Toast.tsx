import { useEffect, useState } from 'react';

export type ToastType = 'success' | 'warning';

interface ToastProps {
  message: string;
  visible: boolean;
  onClose: () => void;
  duration?: number;
  /** busy 模式：不自动消失，带转圈动画（用于导入等耗时操作），需外部置 visible=false 或切回普通模式 */
  busy?: boolean;
  type?: ToastType;
  actionLabel?: string;
  onAction?: () => void;
}

export function Toast({ message, visible, onClose, duration = 2000, busy = false, type = 'success', actionLabel, onAction }: ToastProps) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (visible) {
      setShow(true);
      if (busy) return;
      const timer = setTimeout(() => {
        setShow(false);
        setTimeout(onClose, 300);
      }, actionLabel ? Math.max(duration, 6000) : duration);
      return () => clearTimeout(timer);
    }
  }, [visible, busy, duration, onClose, actionLabel]);

  if (!visible && !show) return null;

  return (
    <div
      className="app-floating"
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: 32,
        left: '50%',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '9px 15px',
        maxWidth: '80vw',
        whiteSpace: 'pre-wrap',
        backgroundColor: 'var(--toast-bg)',
        color: 'var(--toast-text)',
        border: '0.5px solid var(--toast-border)',
        borderRadius: 'var(--radius-float)',
        boxShadow: 'var(--shadow-md)',
        fontSize: 13,
        lineHeight: 1.35,
        pointerEvents: actionLabel ? 'auto' : 'none',
        opacity: show ? 1 : 0,
        transform: `translate(-50%, ${show ? 0 : 6}px)`,
        transition: `opacity var(--motion-change) var(--ease), transform var(--motion-change) var(--ease)`,
      }}
    >
      {busy ? (
        <span
          className="animate-spin"
          style={{
            width: 13,
            height: 13,
            flexShrink: 0,
            borderRadius: '50%',
            border: '2px solid var(--toast-border)',
            borderTopColor: 'var(--accent)',
          }}
        />
      ) : type === 'warning' ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--warning-color)" strokeWidth="2.4" strokeLinecap="round" style={{ flexShrink: 0 }}>
          <path d="M12 5v8" />
          <path d="M12 17.5h.01" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--success-color)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
          <path d="M20 6L9 17l-5-5" />
        </svg>
      )}
      <span>{message}</span>
      {actionLabel && onAction && (
        <button
          onClick={() => { onAction(); onClose(); }}
          style={{ marginLeft: 4, padding: '2px 8px', border: '0.5px solid var(--toast-border)', borderRadius: 5, background: 'transparent', color: 'var(--toast-text)', fontSize: 12, cursor: 'pointer' }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
