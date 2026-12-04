import { useState, useEffect, useRef, useId, useContext, createContext } from 'react';
import { useSettingsStore } from '../../stores/settings-store';
import { useTranslation } from 'react-i18next';
import { confirm, open } from '@tauri-apps/plugin-dialog';
import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { setAlwaysOnTop, detectCloudSync, getMdAssociationStatus, setMdAssociation, scanUnusedAttachments, trashUnusedAttachments, type CloudSyncInfo } from '../../services/tauri-bridge';
import { ThemeSettings } from './ThemeSettings';
import { AgentSettings } from './AgentSettings';
import { MacButton } from './MacButton';

type Tab = 'interface' | 'theme' | 'experience' | 'editor' | 'typography' | 'agent' | 'about';
const RowLabelContext = createContext('');

// 原版 PrefsFormMetrics
const LABEL_WIDTH = 164;   // px
const CONTROL_WIDTH = 220; // px
const ROW_HEIGHT = 32;     // px (略高于原版 30 以适应 web)
const ROW_GAP = 14;        // px rowSpacing
const PAGE_TOP = 28;       // px (web 版不需要 titlebar 72px 空间)
const PAGE_H = 24;         // px bottom inset

interface Props {
  onClose: () => void;
}

export function SettingsDialog({ onClose }: Props) {
  const { t } = useTranslation();
  const { config: activeConfig, draftConfig, updateConfig, saveStatus, saveError, retrySave } = useSettingsStore();
  const config = draftConfig ?? activeConfig;
  const [activeTab, setActiveTab] = useState<Tab>('interface');
  const [cloudInfo, setCloudInfo] = useState<CloudSyncInfo | null>(null);
  const isWindows = navigator.userAgent.includes('Windows');
  const [mdAssociated, setMdAssociated] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ dx: number; dy: number; width: number; height: number } | null>(null);
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    const panel = dialogRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    // 初始由 margin:auto 居中；拖动后切换到固定坐标，避免 transform 与入场动画冲突。
    setPosition({ left: rect.left, top: rect.top });
    dragState.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, width: rect.width, height: rect.height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const panel = dialogRef.current;
    if (!drag || !panel) return;
    const x = Math.min(Math.max(0, event.clientX - drag.dx), window.innerWidth - drag.width);
    const y = Math.min(Math.max(0, event.clientY - drag.dy), window.innerHeight - drag.height);
    setPosition({ left: x, top: y });
  };
  const endDrag = () => { dragState.current = null; };

  useEffect(() => {
    detectCloudSync()
      .then(setCloudInfo)
      .catch(() => {});
  }, []);

  // 浮动设置窗：只在挂载时接管焦点；关闭/卸载时把焦点还给打开它的按钮。
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    if (!isWindows) return;
    getMdAssociationStatus().then(setMdAssociated).catch(() => {});
  }, [isWindows]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'interface', label: t('settings.general') },
    { id: 'theme', label: t('settings.themeStudio') },
    { id: 'experience', label: t('settings.editor') },
    { id: 'editor', label: t('settings.preview') },
    { id: 'typography', label: t('settings.typography') },
    { id: 'agent', label: t('settings.agentIntegration') },
    { id: 'about', label: t('settings.about') },
  ];

  const handleCleanupAttachments = async () => {
    const root = config.storage_path;
    if (!root) return;
    try {
      const found = await scanUnusedAttachments(root);
      if (!found.length) {
        window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: t('settings.noUnusedAttachments') } }));
        return;
      }
      const list = found.slice(0, 10).map(item => item.relative).join('\n');
      const ok = await confirm(
        t('settings.cleanupConfirm', { count: found.length, list: found.length > 10 ? `${list}\n…` : list }),
        { title: t('settings.cleanupAttachments'), kind: 'warning' },
      );
      if (!ok) return;
      const removed = await trashUnusedAttachments(root, found.map(item => item.path));
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: t('settings.cleanupDone', { count: removed }) } }));
    } catch (error) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { type: 'warning', message: `${t('settings.cleanupFailed')}: ${String(error)}` } }));
    }
  };

  const handleSelectFolder = async () => {
    try {
      const selected = await open({ directory: true, multiple: false, title: t('app.selectFolder') });
      if (selected) {
        await updateConfig({ storage_path: selected as string });
      }
    } catch (e) {
      console.error('Failed to select folder:', e);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-label={t('settings.title')}
      tabIndex={-1}
      className="app-surface dialog-content"
      style={{
        position: 'fixed',
        ...(position
          ? { left: position.left, top: position.top, right: 'auto', bottom: 'auto', margin: 0 }
          : { inset: 0, margin: 'auto' }),
        width: 680,
        height: 560,
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: 'calc(100vh - 96px)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        borderRadius: 10,
        backgroundColor: 'var(--bg-primary)',
        boxShadow: 'var(--shadow-window), 0 0 0 0.5px var(--border)',
        zIndex: 50,
      }}
    >
      {/* ── 52px 设置书眉：水平沙色页签 + 窗口关闭 ── */}
      <div
        className="settings-titlebar"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          height: 52,
          flex: 'none',
          display: 'grid',
          gridTemplateColumns: '46px 1fr 46px',
          alignItems: 'center',
          borderBottom: '1px solid var(--hairline)',
          userSelect: 'none',
        }}
      >
        <div />
        <div role="tablist" style={{ display: 'flex', justifyContent: 'center', gap: 2, minWidth: 0 }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                height: 28,
                padding: '0 12px',
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: activeTab === tab.id ? 500 : 400,
                color: activeTab === tab.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                backgroundColor: activeTab === tab.id ? 'var(--selection-bg)' : 'transparent',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          aria-label={t('settings.close')}
          style={{
            width: 46, height: 52, display: 'grid', placeItems: 'center',
            border: 'none', background: 'transparent', cursor: 'pointer',
            color: 'var(--text-secondary)', fontSize: 18,
          }}
          onMouseEnter={(event) => { event.currentTarget.style.backgroundColor = 'var(--danger-color)'; event.currentTarget.style.color = '#fff'; }}
          onMouseLeave={(event) => { event.currentTarget.style.backgroundColor = 'transparent'; event.currentTarget.style.color = 'var(--text-secondary)'; }}
        >
          ×
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 32px 24px', position: 'relative' }}>
        {saveStatus === 'saving' && (
          <div role="status" aria-live="polite" style={{ padding: '6px 0', fontSize: 12, color: 'var(--text-secondary)' }}>
            {t('settings.saving')}
          </div>
        )}
        {saveError && (
          <div role="alert" style={{ margin: '10px 0 0', padding: '8px 10px', borderRadius: 'var(--radius-field)', backgroundColor: 'var(--danger-bg)', color: 'var(--danger-color)', fontSize: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <strong>{t('settings.saveFailed')}</strong>
              <MacButton onClick={() => { void retrySave(); }}>{t('settings.retrySave')}</MacButton>
            </div>
            <div style={{ overflowWrap: 'anywhere', marginTop: 4 }}>{saveError}</div>
          </div>
        )}
        {activeTab !== 'theme' && activeTab !== 'agent' && activeTab !== 'about' && (
          <div style={{ padding: '8px 0 0', fontSize: 11, color: 'var(--text-secondary)' }}>{t('settings.saveHint')}</div>
        )}
        {/* 表单区域 */}
        <div style={{ paddingTop: PAGE_TOP }}>
          {activeTab === 'theme' && <ThemeSettings />}
            {activeTab === 'agent' && <AgentSettings />}
            {activeTab === 'interface' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: ROW_GAP }}>
                {/* Storage Path */}
                <Row label={`${t('settings.storagePath')}:`}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        maxWidth: 160,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        display: 'inline-block',
                      }}>
                        {config.storage_path
                          ? config.storage_path.split('/').slice(-3).join('/')
                          : t('settings.notSet')}
                      </span>
                      <MacButton onClick={handleSelectFolder}>{t('settings.change')}</MacButton>
                    </div>
                    {/* iCloud sync hint */}
                    <ICloudSyncHint
                      cloudInfo={cloudInfo}
                      storagePath={config.storage_path}
                      onUseIcloud={async () => {
                        if (!cloudInfo?.icloud_path) return;
                        const miaoyanDir = `${cloudInfo.icloud_path}/MiaoYan`;
                        await updateConfig({ storage_path: miaoyanDir });
                      }}
                    />
                  </div>
                </Row>

                <Separator />

                <Row label={`${t('settings.splitMode')}:`}>
                  <MacSelect
                    value={config.split_mode}
                    onChange={(v) => updateConfig({ split_mode: v as any })}
                    options={[
                      { value: 'split', label: t('settings.splitView') },
                      { value: 'editor', label: t('settings.editorOnly') },
                      { value: 'preview', label: t('settings.previewOnly') },
                    ]}
                  />
                </Row>

                <Row label={`${t('settings.folderSort')}:`}>
                  <MacSelect
                    value={config.folder_sort}
                    onChange={(v) => updateConfig({ folder_sort: v as 'name' | 'modified' })}
                    options={[
                      { value: 'name', label: t('settings.folderSortName') },
                      { value: 'modified', label: t('settings.folderSortModified') },
                    ]}
                  />
                </Row>

                <Row label={`${t('settings.theme')}:`}>
                  <MacSelect
                    value={config.theme}
                    onChange={(v) => updateConfig({ theme: v })}
                    options={[
                      { value: 'system', label: t('settings.themeSystem') },
                      { value: 'light', label: t('settings.themeLight') },
                      { value: 'dark', label: t('settings.themeDark') },
                    ]}
                  />
                </Row>

                <Row label={`${t('settings.uiFont')}:`}>
                  <MacInput
                    value={config.ui_font_family}
                    onChange={(v) => updateConfig({ ui_font_family: v })}
                  />
                </Row>

                <Row label={`${t('settings.language')}:`}>
                  <MacSelect
                    value={config.language}
                    onChange={(v) => updateConfig({ language: v })}
                    options={[
                      { value: 'zh-Hans', label: '简体中文' },
                      { value: 'zh-Hant', label: '繁體中文' },
                      { value: 'en', label: 'English' },
                      { value: 'es', label: 'Español' },
                      { value: 'ja', label: '日本語' },
                    ]}
                  />
                </Row>

                <Row label={`${t('settings.buttonDisplay')}:`}>
                  <MacSelect
                    value={config.button_display}
                    onChange={(v) => updateConfig({ button_display: v as any })}
                    options={[
                      { value: 'always', label: t('settings.buttonAlways') },
                      { value: 'hover', label: t('settings.buttonHover') },
                      { value: 'hide', label: t('settings.buttonHide') },
                    ]}
                  />
                </Row>

                <Row label={`${t('settings.alwaysOnTop')}:`}>
                  <MacSelect
                    value={config.always_on_top ? 'yes' : 'no'}
                    onChange={async (v) => {
                      const enabled = v === 'yes';
                      await updateConfig({ always_on_top: enabled });
                      await setAlwaysOnTop(enabled);
                    }}
                    options={[
                      { value: 'yes', label: t('settings.yes') },
                      { value: 'no', label: t('settings.no') },
                    ]}
                  />
                </Row>

                <Row label={`${t('settings.quickLaunch')}:`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div
                      style={{
                        width: CONTROL_WIDTH,
                        height: ROW_HEIGHT - 4,
                        border: '1px solid var(--hairline)',
                        borderRadius: 'var(--radius-field)',
                        backgroundColor: 'var(--field-fill)',
                        color: 'var(--text-primary)',
                        fontSize: 13,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {config.quick_launch_shortcut || '⌘⌥M'}
                    </div>
                  </div>
                </Row>

                {isWindows && (
                  <Row label={`${t('settings.fileAssociation')}:`}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <MacSelect
                        value={mdAssociated ? 'yes' : 'no'}
                        onChange={async (v) => {
                          const enabled = v === 'yes';
                          try {
                            await setMdAssociation(enabled);
                            setMdAssociated(enabled);
                          } catch (e) {
                            console.error('Failed to set file association:', e);
                          }
                        }}
                        options={[
                          { value: 'yes', label: t('settings.yes') },
                          { value: 'no', label: t('settings.no') },
                        ]}
                      />
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)', maxWidth: CONTROL_WIDTH, lineHeight: '16px' }}>
                        {t('settings.fileAssociationHint')}
                      </span>
                    </div>
                  </Row>
                )}
              </div>
            )}

            {activeTab === 'experience' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: ROW_GAP }}>
                <Row label={`${t('settings.fontFamily')}:`}>
                  <MacInput
                    value={config.content_font_family}
                    onChange={(v) => updateConfig({ content_font_family: v })}
                  />
                </Row>
                <Row label={`${t('settings.fontSize')}:`}>
                  <MacInput
                    type="number"
                    min={8} max={96}
                    value={String(config.editor_font_size)}
                    onChange={(v) => updateConfig({ editor_font_size: Number(v) })}
                    width={80}
                  />
                </Row>
                <Row label={`${t('settings.autoSaveInterval')}:`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MacInput
                      type="number"
                      min={0} max={3_600_000} step={1}
                      value={String(config.auto_save_interval)}
                      onChange={(v) => updateConfig({ auto_save_interval: Number(v) })}
                      width={80}
                    />
                    <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>ms</span>
                  </div>
                </Row>

                <Separator />

                <Row label={`${t('settings.lineEnding')}:`}>
                  <MacSelect
                    value={config.line_ending}
                    onChange={(v) => updateConfig({ line_ending: v as 'lf' | 'crlf' })}
                    options={[
                      { value: 'lf', label: `LF (${t('settings.lineEndingLF')})` },
                      { value: 'crlf', label: `CRLF (${t('settings.lineEndingCRLF')})` },
                    ]}
                  />
                </Row>
                <Row label={`${t('settings.lineSpacing')}:`}>
                  <MacInput
                    type="number"
                    min={0.5} max={10}
                    value={String(config.line_spacing)}
                    onChange={(v) => {
                      const val = Number(v);
                      if (val >= 0.5 && val <= 10) updateConfig({ line_spacing: val });
                    }}
                    width={80}
                    step={0.5}
                  />
                </Row>
                <Row label={`${t('settings.letterSpacing')}:`}>
                  <MacInput
                    type="number"
                    min={0} max={2}
                    value={String(config.letter_spacing)}
                    onChange={(v) => {
                      const val = Number(v);
                      if (val >= 0 && val <= 2) updateConfig({ letter_spacing: val });
                    }}
                    width={80}
                    step={0.1}
                  />
                </Row>

                <Separator />

                <ShortcutList />
              </div>
            )}

            {activeTab === 'editor' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: ROW_GAP }}>
                <Row label={`${t('settings.previewFontSize')}:`}>
                  <MacInput
                    type="number"
                    min={8} max={96}
                    value={String(config.preview_font_size)}
                    onChange={(v) => updateConfig({ preview_font_size: Number(v) })}
                    width={80}
                  />
                </Row>
                <Row label={`${t('settings.codeFont')}:`}>
                  <MacInput
                    value={config.code_font_family}
                    onChange={(v) => updateConfig({ code_font_family: v })}
                  />
                </Row>

                <Separator />

                <Row label={`${t('settings.previewWidth')}:`}>
                  <MacSelect
                    value={config.preview_width}
                    onChange={(v) => updateConfig({ preview_width: v as any })}
                    options={[
                      { value: '600', label: '600px' },
                      { value: '800', label: '800px' },
                      { value: '1000', label: '1000px' },
                      { value: '1200', label: '1200px' },
                      { value: '1400', label: '1400px' },
                      { value: 'full', label: t('settings.previewWidthFull') },
                    ]}
                  />
                </Row>

                <Separator />

                <Row label={`${t('settings.imageUploadService')}:`}>
                  <MacSelect
                    value={config.image_upload_service}
                    onChange={(v) => updateConfig({ image_upload_service: v as any })}
                    options={[
                      { value: 'none', label: t('settings.imageUploadNone') },
                      { value: 'picgo', label: 'PicGo' },
                      { value: 'piclist', label: 'PicList' },
                      { value: 'upic', label: 'uPic' },
                      { value: 'picsee', label: 'Picsee' },
                      { value: 's3', label: 'S3 / R2' },
                    ]}
                  />
                </Row>

                <Separator />

                <Row label={`${t('settings.cleanupAttachments')}:`}>
                  <MacButton onClick={() => { void handleCleanupAttachments(); }}>{t('settings.cleanupAction')}</MacButton>
                </Row>

                <Separator />

                {config.image_upload_service === 's3' && (
                  <>
                    <Row label={`${t('settings.s3Endpoint')}:`}>
                      <MacInput value={config.s3_endpoint} onChange={(value) => updateConfig({ s3_endpoint: value })} />
                    </Row>
                    <Row label={`${t('settings.s3Bucket')}:`}>
                      <MacInput value={config.s3_bucket} onChange={(value) => updateConfig({ s3_bucket: value })} />
                    </Row>
                    <Row label={`${t('settings.s3Region')}:`}>
                      <MacInput value={config.s3_region} onChange={(value) => updateConfig({ s3_region: value })} />
                    </Row>
                    <Row label={`${t('settings.s3PublicBase')}:`}>
                      <MacInput value={config.s3_public_base} onChange={(value) => updateConfig({ s3_public_base: value })} />
                    </Row>
                    <div style={{ marginLeft: LABEL_WIDTH + 16, fontSize: 11, color: 'var(--text-tertiary)', lineHeight: 1.5 }}>
                      {t('settings.s3SecretHint')}
                    </div>
                  </>
                )}

                <Row label={`${t('settings.debugLog')}:`}>
                  <MacSelect
                    value={config.debug_log ? 'yes' : 'no'}
                    onChange={(v) => updateConfig({ debug_log: v === 'yes' })}
                    options={[
                      { value: 'yes', label: t('settings.yes') },
                      { value: 'no', label: t('settings.no') },
                    ]}
                  />
                </Row>
              </div>
            )}

            {activeTab === 'typography' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: ROW_GAP }}>
                <Row label={`${t('settings.titleFontSize')}:`}>
                  <MacInput
                    type="number"
                    min={12} max={48}
                    value={String(config.title_font_size)}
                    onChange={(v) => {
                      const val = Number(v);
                      if (val >= 12 && val <= 48) updateConfig({ title_font_size: val });
                    }}
                    width={80}
                  />
                </Row>
                <Row label={`${t('settings.presentationFontSize')}:`}>
                  <MacInput
                    type="number"
                    min={16} max={72}
                    value={String(config.presentation_font_size)}
                    onChange={(v) => {
                      const val = Number(v);
                      if (val >= 16 && val <= 72) updateConfig({ presentation_font_size: val });
                    }}
                    width={80}
                  />
                </Row>
                <Row label={`${t('settings.lineHeight')}:`}>
                  <MacInput
                    type="number"
                    min={1} max={3}
                    value={String(config.line_height)}
                    onChange={(v) => {
                      const val = Number(v);
                      if (val >= 1.0 && val <= 3.0) updateConfig({ line_height: val });
                    }}
                    width={80}
                    step={0.1}
                  />
                </Row>
              </div>
            )}

            {activeTab === 'about' && <AboutPanel />}
        </div>
      </div>
    </div>
  );
}

// ── 原版 makePreferencesRow 对应：164px 右对齐标签 + 16px 间距 + 控件 ──
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <RowLabelContext.Provider value={label}>
    <div style={{ display: 'flex', alignItems: 'center', minHeight: ROW_HEIGHT }}>
      <span style={{
        width: LABEL_WIDTH,
        flexShrink: 0,
        textAlign: 'right',
        fontSize: 13,
        color: 'var(--text-secondary)',
        paddingRight: 16,
        lineHeight: `${ROW_HEIGHT}px`,
      }}>
        {label}
      </span>
      <div style={{ flex: 1 }}>
        {children}
      </div>
    </div>
    </RowLabelContext.Provider>
  );
}

// 分隔线，与原版 makePreferencesSeparator 对应（从 label 右边开始）
function Separator() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', minHeight: 1 }}>
      <div style={{ width: LABEL_WIDTH + 16, flexShrink: 0 }} />
      <div style={{ flex: 1, height: '0.5px', backgroundColor: 'var(--border)' }} />
    </div>
  );
}

// macOS 风格 NSPopUpButton 对应的 select
function MacSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  const label = useContext(RowLabelContext);
  return (
    <div style={{ position: 'relative', width: CONTROL_WIDTH }}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          appearance: 'none',
          WebkitAppearance: 'none',
          width: '100%',
          height: ROW_HEIGHT - 4,
          paddingLeft: 10,
          paddingRight: 28,
          fontSize: 13,
          border: '0.5px solid var(--hairline)',
          borderRadius: 'var(--radius-field)',
          backgroundColor: 'var(--control-fill)',
          color: 'var(--text-primary)',
          cursor: 'pointer',
                  }}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      {/* chevron */}
      <svg
        style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
        width="11" height="11" viewBox="0 0 24 24"
        fill="none" stroke="var(--text-tertiary)" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </div>
  );
}

// macOS 风格文本输入
function MacInput({
  value, onChange, type = 'text', width, step, min, max,
}: {
  value: string;
  onChange: (v: string) => void | Promise<boolean>;
  type?: string;
  width?: number;
  step?: number;
  min?: number;
  max?: number;
}) {
  const { t } = useTranslation();
  const label = useContext(RowLabelContext);
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const committed = useRef(value);
  const composing = useRef(false);
  const errorId = useId();
  useEffect(() => {
    setDraft(value);
    committed.current = value;
    setInvalid(false);
  }, [value]);
  const commit = () => {
    const input = inputRef.current;
    if (!input || composing.current) return;
    const currentValue = input.value;
    if (!currentValue.trim() || !input.checkValidity()) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (committed.current === currentValue) return;
    committed.current = currentValue;
    void onChange(currentValue);
  };
  return (
    <div style={{ width: width ?? CONTROL_WIDTH }}>
      <input
        ref={inputRef}
        aria-label={label}
        type={type}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setInvalid(false); }}
        onBlur={commit}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onKeyDown={(e) => {
          if (composing.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
          if (e.key === 'Enter') { e.preventDefault(); commit(); }
        }}
        step={step ?? (type === 'number' ? 'any' : undefined)}
        min={min}
        max={max}
        required
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        style={{
          width: '100%', height: ROW_HEIGHT - 4, paddingLeft: 8, paddingRight: 8, fontSize: 13,
          border: `0.5px solid ${invalid ? 'var(--danger-color)' : 'var(--hairline)'}`,
          borderRadius: 'var(--radius-field)', backgroundColor: 'var(--field-fill)', color: 'var(--text-primary)',
        }}
      />
      {invalid && <span id={errorId} role="alert" style={{ display: 'block', marginTop: 3, fontSize: 11, color: 'var(--danger-color)' }}>{t('settings.invalidValue')}</span>}
    </div>
  );
}

// 快捷键列表
function ShortcutList() {
  const { t } = useTranslation();
  const shortcuts = [
    { keys: '⌘N', action: t('shortcuts.newNote') },
    { keys: '⌘F', action: t('shortcuts.search') },
    { keys: '⌘1', action: t('shortcuts.toggleSidebar') },
    { keys: '⌘2', action: t('shortcuts.toggleNotesList') },
    { keys: '⌘3', action: t('shortcuts.togglePreview') },
    { keys: '⌘\\', action: t('shortcuts.cycleViewMode') },
    { keys: '⌘4', action: t('shortcuts.presentation') },
    { keys: '⌘,', action: t('shortcuts.settings') },
    { keys: '⌘B', action: t('shortcuts.bold') },
    { keys: '⌘I', action: t('shortcuts.italic') },
    { keys: '⌘K', action: t('shortcuts.link') },
    { keys: '⌘E', action: t('shortcuts.codeBlock') },
    { keys: '⌘⌥M', action: t('shortcuts.quickLaunch') || 'Quick Launch' },
  ];

  return (
    <div>
      <div style={{
        fontSize: 11,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        color: 'var(--text-tertiary)',
        paddingLeft: LABEL_WIDTH + 16,
        marginBottom: 10,
      }}>
        {t('settings.shortcuts')}
      </div>
      {shortcuts.map((s) => (
        <div
          key={s.keys}
          style={{
            display: 'flex',
            alignItems: 'center',
            minHeight: 26,
            marginBottom: 2,
          }}
        >
          <span style={{
            width: LABEL_WIDTH,
            flexShrink: 0,
            textAlign: 'right',
            fontSize: 13,
            color: 'var(--text-secondary)',
            paddingRight: 16,
          }}>
            {s.action}
          </span>
          <kbd style={{
            fontSize: 12,
            fontFamily: 'ui-monospace, monospace',
            color: 'var(--text-secondary)',
            backgroundColor: 'var(--field-fill)',
            border: '0.5px solid var(--hairline)',
            borderRadius: 4,
            padding: '1px 6px',
          }}>
            {s.keys}
          </kbd>
        </div>
      ))}
    </div>
  );
}

// iCloud 同步提示组件
function ICloudSyncHint({
  cloudInfo,
  storagePath,
  onUseIcloud,
}: {
  cloudInfo: CloudSyncInfo | null;
  storagePath: string;
  onUseIcloud: () => Promise<void>;
}) {
  const { t } = useTranslation();

  // macOS + iCloud 可用：判断是否已在 iCloud 目录
  if (cloudInfo && cloudInfo.status === 'Available' && cloudInfo.icloud_path) {
    const alreadyInIcloud = storagePath.startsWith(cloudInfo.icloud_path);
    if (alreadyInIcloud) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: 'var(--success-color)', display: 'inline-block' }} />
          <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
            {t('sync.icloudAvailable')}
          </span>
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
          {t('sync.icloudAvailable')}
        </span>
        <button
          onClick={onUseIcloud}
          style={{
            fontSize: 11,
            color: 'var(--system-blue)',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 0,
            textDecoration: 'underline',
          }}
        >
          {t('sync.useIcloud')}
        </button>
      </div>
    );
  }

  // 非 macOS 或 iCloud 不可用：显示灰色提示
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
      <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
        {t('sync.hint')}
      </span>
    </div>
  );
}

// ── 关于面板：版本信息 + GitHub 更新检查 ──
const GITHUB_REPO_URL = 'https://github.com/MLeft/MiaoYan-tauri';
const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/MLeft/MiaoYan-tauri/releases/latest';

type UpdateCheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest' }
  | { status: 'available'; version: string; url: string }
  | { status: 'error' };

function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map(Number);
  const pb = b.replace(/^v/i, '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function AboutPanel() {
  const { t } = useTranslation();
  const [version, setVersion] = useState('');
  const [checkState, setCheckState] = useState<UpdateCheckState>({ status: 'idle' });

  const checkUpdate = async (current: string) => {
    setCheckState({ status: 'checking' });
    try {
      const res = await fetch(GITHUB_LATEST_RELEASE_API, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`GitHub API ${res.status}`);
      const data = await res.json();
      const latest = String(data.tag_name || '').replace(/^v/i, '');
      if (latest && current && compareVersions(latest, current) > 0) {
        setCheckState({ status: 'available', version: latest, url: data.html_url });
      } else {
        setCheckState({ status: 'latest' });
      }
    } catch (err) {
      console.warn('Update check failed:', err);
      setCheckState({ status: 'error' });
    }
  };

  // 打开关于页时加载版本并自动检查一次
  useEffect(() => {
    let cancelled = false;
    getVersion()
      .then((v) => {
        if (cancelled) return;
        setVersion(v);
        checkUpdate(v);
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checking = checkState.status === 'checking';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ROW_GAP }}>
      <Row label={`${t('about.version')}:`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{
              fontSize: 13,
              fontFamily: 'ui-monospace, monospace',
              color: 'var(--text-primary)',
            }}>
              {version ? `v${version}` : '—'}
            </span>
            <MacButton onClick={() => { if (!checking && version) checkUpdate(version); }}>
              {checking ? t('about.checking') : t('about.checkUpdate')}
            </MacButton>
          </div>
          {checkState.status === 'latest' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: 'var(--success-color)', display: 'inline-block' }} />
              <span style={{ fontSize: 12, color: 'var(--success-color)' }}>{t('about.latest')}</span>
            </div>
          )}
          {checkState.status === 'available' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {t('about.newVersion')} v{checkState.version}
              </span>
              <button
                onClick={() => openUrl(checkState.url)}
                style={{
                  height: ROW_HEIGHT - 4,
                  paddingLeft: 12,
                  paddingRight: 12,
                  fontSize: 13,
                  fontWeight: 600,
                  border: 'none',
                  borderRadius: 6,
                  backgroundColor: 'var(--accent)',
                  color: 'white',
                  cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                }}
              >
                {t('about.download')}
              </button>
            </div>
          )}
          {checkState.status === 'error' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: 'var(--danger-color)', display: 'inline-block' }} />
              <span style={{ fontSize: 12, color: 'var(--danger-color)' }}>{t('about.checkFailed')}</span>
            </div>
          )}
        </div>
      </Row>

      <Separator />

      <Row label="GitHub:">
        <button
          onClick={() => openUrl(GITHUB_REPO_URL)}
          style={{
            fontSize: 13,
            color: 'var(--system-blue)',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 0,
            textDecoration: 'underline',
          }}
        >
          github.com/MLeft/MiaoYan-tauri
        </button>
      </Row>
    </div>
  );
}
