import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettingsStore } from '../../stores/settings-store';
import {
  BUILTIN_THEMES,
  COLOR_TOKEN_GROUPS,
  SHARED_TOKEN_GROUPS,
  applyThemeToDocument,
  cloneTheme,
  normalizeTheme,
  resolveIsDark,
  resolveTheme,
  type ThemeDefinition
} from '../../theme';

function isShadowToken(key: string) {
  return key.startsWith('--shadow');
}

function presetCardStyle(theme: ThemeDefinition): React.CSSProperties {
  return {
    background: theme.light['--app-backdrop'],
    ['--preset-accent' as string]: theme.light['--accent'],
    ['--preset-text' as string]: theme.light['--text-primary']
  };
}

export function ThemeSettings() {
  const { config, updateConfig } = useSettingsStore();
  const savedTheme = useMemo(() => resolveTheme(config), [config.theme_id, config.custom_themes]);
  const [draft, setDraft] = useState<ThemeDefinition>(() => cloneTheme(savedTheme));
  const [dirty, setDirty] = useState(false);
  const [name, setName] = useState(savedTheme.name);
  const [jsonText, setJsonText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(savedTheme);
  const isDark = resolveIsDark(config.theme);
  const customThemes = config.custom_themes || [];
  const draftIsCustom = customThemes.some(theme => theme.id === draft.id);

  useEffect(() => { savedRef.current = savedTheme; }, [savedTheme]);

  useEffect(() => {
    if (!dirty) {
      setDraft(cloneTheme(savedTheme));
      setName(savedTheme.name);
    }
  }, [savedTheme, dirty]);

  useEffect(() => {
    if (dirty) applyThemeToDocument(draft, isDark);
  }, [draft, dirty, isDark]);

  useEffect(() => () => {
    const current = useSettingsStore.getState().config;
    applyThemeToDocument(resolveTheme(current), resolveIsDark(current.theme));
  }, []);

  const touch = (mutate: (next: ThemeDefinition) => void) => {
    setDraft(previous => {
      const next = cloneTheme(previous);
      mutate(next);
      return next;
    });
    setDirty(true);
    setError('');
  };

  const loadTheme = (theme: ThemeDefinition) => {
    const next = cloneTheme(theme);
    setDraft(next);
    setName(theme.name);
    setJsonText(JSON.stringify(next, null, 2));
    setDirty(true);
    setError('');
    applyThemeToDocument(next, isDark);
  };

  const reset = () => {
    const next = cloneTheme(savedRef.current);
    setDraft(next);
    setName(next.name);
    setDirty(false);
    setError('');
    applyThemeToDocument(next, isDark);
  };

  const save = async (asNew = false) => {
    if (saving) return;
    const current = useSettingsStore.getState().config;
    const list = current.custom_themes || [];
    const existing = !draft.builtIn && list.some(theme => theme.id === draft.id);
    const id = existing && !asNew ? draft.id : `custom-${crypto.randomUUID()}`;
    const nextTheme: ThemeDefinition = {
      ...cloneTheme(draft),
      id,
      name: name.trim() || `${draft.name} 自定义`,
      builtIn: false
    };
    const nextList = existing && !asNew ? list.map(theme => theme.id === id ? nextTheme : theme) : [...list, nextTheme];
    setSaving(true);
    const ok = await updateConfig({ theme_id: id, custom_themes: nextList });
    setSaving(false);
    if (!ok) { setError('主题保存失败，请重试。'); return; }
    setDraft(cloneTheme(nextTheme));
    setName(nextTheme.name);
    setDirty(false);
    setError('');
  };

  const remove = async () => {
    if (!draftIsCustom) return;
    const current = useSettingsStore.getState().config;
    const removedId = draft.id;
    const nextList = (current.custom_themes || []).filter(theme => theme.id !== removedId);
    const nextActive = current.theme_id === removedId ? 'paper-ink' : current.theme_id;
    const ok = await updateConfig({ theme_id: nextActive, custom_themes: nextList });
    if (!ok) { setError('删除失败，请重试。'); return; }
    const next = resolveTheme({ ...current, theme_id: nextActive, custom_themes: nextList });
    setDraft(cloneTheme(next));
    setName(next.name);
    setDirty(false);
    setError('');
    applyThemeToDocument(next, resolveIsDark(current.theme));
  };

  const applyJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<ThemeDefinition>;
      const next = normalizeTheme(parsed);
      setDraft(next);
      setName(next.name);
      setDirty(true);
      setError('');
      applyThemeToDocument(next, isDark);
    } catch (cause) {
      setError(`JSON 无效：${String(cause)}`);
    }
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(draft, null, 2));
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: '主题 JSON 已复制' } }));
    } catch {
      setError('无法写入剪贴板；请在高级 JSON 中手动复制。');
    }
  };

  const previewStyle = (mode: 'light' | 'dark'): React.CSSProperties => {
    const tokens = draft[mode];
    return {
      background: tokens['--bg-primary'],
      color: tokens['--text-primary'],
      borderColor: tokens['--border']
    };
  };

  return (
    <div className="theme-studio">
      <div className="theme-studio-head">
        <div className="grow">
          <div className="theme-studio-desc">所有视觉变量都可 DIY。选择预设后可直接改；保存会生成一份自定义主题。</div>
        </div>
        <span className="theme-token-mode" title="未保存的改动">{dirty ? '未保存' : '已保存'}</span>
      </div>

      <div className="theme-preview">
        <div className="theme-preview-card" style={previewStyle('light')}>
          <div className="tp-title">在噪音里写作</div>
          <div className="tp-text">写作不是把想法倒出来，而是把它想清楚。</div>
          <span className="tp-chip" style={{ background: draft.light['--accent'], color: draft.light['--text-inverse'] }}>强调</span>
          <span className="tp-chip" style={{ background: draft.light['--selection-bg'], color: draft.light['--selection-text'] }}>选择</span>
        </div>
        <div className="theme-preview-card" style={previewStyle('dark')}>
          <div className="tp-title">在噪音里写作</div>
          <div className="tp-text">写作不是把想法倒出来，而是把它想清楚。</div>
          <span className="tp-chip" style={{ background: draft.dark['--accent'], color: draft.dark['--text-inverse'] }}>强调</span>
          <span className="tp-chip" style={{ background: draft.dark['--selection-bg'], color: draft.dark['--selection-text'] }}>选择</span>
        </div>
      </div>

      <div className="theme-preset-grid">
        {BUILTIN_THEMES.map(theme => (
          <button
            key={theme.id}
            className={`theme-preset-card${draft.id === theme.id ? ' active' : ''}`}
            onClick={() => loadTheme(theme)}
            title={theme.description}
          >
            <span className="theme-preset-swatch" style={presetCardStyle(theme)} />
            <div className="theme-preset-name">{theme.name}</div>
            <div className="theme-preset-desc">{theme.builtIn ? '内置' : '自定义'}</div>
          </button>
        ))}
      </div>

      {customThemes.length > 0 && (
        <div className="theme-preset-grid">
          {customThemes.map(theme => (
            <button
              key={theme.id}
              className={`theme-preset-card${draft.id === theme.id ? ' active' : ''}`}
              onClick={() => loadTheme(theme)}
              title={theme.description || theme.name}
            >
              <span className="theme-preset-swatch" style={presetCardStyle(theme)} />
              <div className="theme-preset-name">{theme.name}</div>
              <div className="theme-preset-desc">自定义</div>
            </button>
          ))}
        </div>
      )}

      <div className="theme-actions">
        <input className="theme-name-input" value={name} onChange={event => { setName(event.target.value); setDirty(true); }} placeholder="主题名称" />
        <button className={`theme-btn${dirty ? ' primary' : ''}`} onClick={() => void save(false)} disabled={saving}>{saving ? '保存中…' : dirty ? '保存' : '已保存'}</button>
        <button className="theme-btn" onClick={() => void save(true)} disabled={saving}>另存为</button>
        <button className="theme-btn" onClick={reset} disabled={!dirty}>重置</button>
        <button className="theme-btn danger" onClick={() => void remove()} disabled={!draftIsCustom}>删除当前</button>
        <button className="theme-btn" onClick={() => void copyJson()}>复制 JSON</button>
      </div>
      {error && <div className="theme-error" role="alert">{error}</div>}

      {COLOR_TOKEN_GROUPS.map(group => (
        <details className="theme-group" key={group.id} open={group.id === 'surface' || group.id === 'brand'}>
          <summary>{group.title}</summary>
          {group.description && <div className="theme-group-desc">{group.description}</div>}
          {group.tokens.map(token => (
            <div className="theme-token-row" key={token.key}>
              <span className="theme-token-label" title={token.key}>{token.label}</span>
              <span className="theme-token-cell">
                {!isShadowToken(token.key) && <span className="theme-swatch" style={{ background: draft.light[token.key] }} />}
                <span className="theme-token-mode">浅</span>
                <input
                  className="theme-token-input"
                  value={draft.light[token.key] ?? ''}
                  onChange={event => touch(next => { next.light[token.key] = event.target.value; })}
                  spellCheck={false}
                  aria-label={`${token.label} 浅色`}
                />
              </span>
              <span className="theme-token-cell">
                {!isShadowToken(token.key) && <span className="theme-swatch" style={{ background: draft.dark[token.key] }} />}
                <span className="theme-token-mode">深</span>
                <input
                  className="theme-token-input"
                  value={draft.dark[token.key] ?? ''}
                  onChange={event => touch(next => { next.dark[token.key] = event.target.value; })}
                  spellCheck={false}
                  aria-label={`${token.label} 深色`}
                />
              </span>
            </div>
          ))}
        </details>
      ))}

      {SHARED_TOKEN_GROUPS.map(group => (
        <details className="theme-group" key={group.id}>
          <summary>{group.title}</summary>
          {group.description && <div className="theme-group-desc">{group.description}</div>}
          {group.tokens.map(token => (
            <div className="theme-token-row" key={token.key}>
              <span className="theme-token-label" title={token.key}>{token.label}</span>
              <span className="theme-token-cell">
                <input
                  className="theme-token-input"
                  value={draft.shared[token.key] ?? ''}
                  onChange={event => touch(next => { next.shared[token.key] = event.target.value; })}
                  spellCheck={false}
                  aria-label={token.label}
                />
              </span>
            </div>
          ))}
        </details>
      ))}

      <details
        className="theme-group"
        onToggle={event => { if (event.currentTarget.open) setJsonText(JSON.stringify(draft, null, 2)); }}
      >
        <summary>高级 · JSON</summary>
        <div className="theme-group-desc">完整主题定义；可导入导出、直接改任意 token。</div>
        <textarea className="theme-advanced" value={jsonText} onChange={event => setJsonText(event.target.value)} spellCheck={false} placeholder="粘贴主题 JSON" />
        <div className="theme-actions" style={{ marginTop: 6 }}>
          <button className="theme-btn" onClick={applyJson}>应用 JSON</button>
          <button className="theme-btn" onClick={() => setJsonText(JSON.stringify(draft, null, 2))}>填充当前</button>
        </div>
      </details>

      <div className="theme-note">
        主题控制颜色、材质、字体、圆角、阴影与动效；正文/代码字体在「字体」页。布局尺寸不随主题改变，避免把窗口拧坏。
      </div>
    </div>
  );
}