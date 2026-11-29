export function MacButton({ onClick, children, disabled = false }: { onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        height: 28,
        paddingLeft: 12,
        paddingRight: 12,
        fontSize: 13,
        border: '0.5px solid var(--hairline)',
        borderRadius: 'var(--radius-field)',
        backgroundColor: 'var(--control-fill)',
        color: 'var(--text-primary)',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}