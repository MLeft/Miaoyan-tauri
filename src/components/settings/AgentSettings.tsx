import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirm } from '@tauri-apps/plugin-dialog';
import { getMcpClientConfig, getMcpStatus, rotateMcpToken, setMcpEnabled, type McpStatus } from '../../services/tauri-bridge';
import { MacButton } from './MacButton';

export function AgentSettings() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getMcpStatus());
    } catch (cause) {
      setError(String(cause));
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggle = async (enabled: boolean) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await setMcpEnabled(enabled));
    } catch (cause) {
      setError(String(cause));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    setError('');
    try {
      const config = await getMcpClientConfig();
      await navigator.clipboard.writeText(config);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (cause) {
      setError(String(cause));
    }
  };

  const rotate = async () => {
    if (!(await confirm(t('settings.agentRotateConfirm'), { title: t('settings.agentToken') }))) return;
    setBusy(true);
    setError('');
    try {
      setStatus(await rotateMcpToken());
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  };

  const running = status?.running === true;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 4 }}>
      <div>
        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{t('settings.agentIntro')}</div>
        <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4 }}>{t('settings.agentSecurity')}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <MacButton onClick={() => void toggle(!(status?.enabled ?? false))} disabled={busy}>
          {status?.enabled ? t('settings.agentDisable') : t('settings.agentEnable')}
        </MacButton>
        <span style={{ fontSize: 12, color: running ? 'var(--accent)' : 'var(--text-secondary)' }}>
          {running ? t('settings.agentRunning') : t('settings.agentStopped')}
        </span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
        {t('settings.agentEndpoint')}: <code>{status?.endpoint ?? 'http://127.0.0.1:27123/mcp'}</code>
      </div>
      {(status?.error || error) && (
        <div role="alert" style={{ fontSize: 12, color: 'var(--danger-color)' }}>{status?.error || error}</div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <MacButton onClick={() => void copy()}>{copied ? t('settings.agentCopied') : t('settings.agentCopyConfig')}</MacButton>
        <MacButton onClick={() => void rotate()} disabled={busy}>{t('settings.agentRotate')}</MacButton>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.5 }}>{t('settings.agentTools')}</div>
    </div>
  );
}