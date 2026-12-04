import { create } from 'zustand';
import type { AppConfig } from '../types';
import { getConfig, saveConfig, setScanRoots } from '../services/tauri-bridge';
import { pathIdentity } from '../utils/path-identity';
import settingsSpec from '../../shared/settings-spec.json';

interface SettingsState {
  config: AppConfig;
  draftConfig: AppConfig | null;
  storageRevision: number;
  loaded: boolean;
  loadError: string | null;
  saveStatus: 'idle' | 'saving' | 'error';
  saveError: string | null;
  loadConfig: () => Promise<void>;
  updateConfig: (partial: Partial<AppConfig>) => Promise<boolean>;
  retrySave: () => Promise<boolean>;
  applyExternalConfig: (config: AppConfig) => void;
}

const UI_FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const CONTENT_FONT_STACK = "'TsangerJinKai02-W04', 'TsangerJinKai02', 'Kaiti SC', 'STKaiti', 'KaiTi', 'PingFang SC', serif";

const defaultConfig: AppConfig = {
  storage_path: '',
  theme: 'system',
  theme_id: 'paper-ink',
  custom_themes: [],
  language: 'en',
  editor_font_family: CONTENT_FONT_STACK,
  editor_font_size: 16,
  preview_font_family: CONTENT_FONT_STACK,
  preview_font_size: 16,
  ui_font_family: UI_FONT_STACK,
  content_font_family: CONTENT_FONT_STACK,
  code_font_family: 'Menlo, monospace',
  show_sidebar: true,
  show_notes_list: true,
  folder_sort: 'name',
  split_mode: 'split',
  auto_save_interval: 1500,
  button_display: 'always',
  always_on_top: false,
  quick_launch_shortcut: '',
  preview_width: '800',
  line_ending: 'lf',
  title_font_size: 20,
  presentation_font_size: 24,
  line_height: 1.7,
  line_spacing: 3.0,
  letter_spacing: 0.5,
  image_upload_service: 'none',
  extra_folders: [],
  debug_log: false,
  s3_endpoint: '',
  s3_bucket: '',
  s3_region: 'auto',
  s3_public_base: '',
};

const numericSettings = settingsSpec.numeric as unknown as Partial<Record<keyof AppConfig, [number, number]>>;

const choiceSettings = settingsSpec.choices as Partial<Record<keyof AppConfig, string[]>>;

function invalidSetting(partial: Partial<AppConfig>): string | null {
  for (const [key, [min, max]] of Object.entries(numericSettings)) {
    if (!(key in partial)) continue;
    const value = partial[key as keyof AppConfig];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return key;
    if (settingsSpec.integer.includes(key) && !Number.isInteger(value)) return key;
  }
  for (const [key, choices] of Object.entries(choiceSettings)) {
    if (key in partial && !choices.includes(partial[key as keyof AppConfig] as string)) return key;
  }
  for (const key of ['ui_font_family', 'content_font_family', 'code_font_family'] as const) {
    if (key in partial && (typeof partial[key] !== 'string' || !partial[key]!.trim())) return key;
  }
  if ('theme_id' in partial && (typeof partial.theme_id !== 'string' || !partial.theme_id.trim())) return 'theme_id';
  if ('custom_themes' in partial && !Array.isArray(partial.custom_themes)) return 'custom_themes';
  return null;
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  let saveQueue: Promise<unknown> = Promise.resolve();
  let revision = 0;
  const fail = (error: string) => {
    set({ saveStatus: 'error', saveError: error });
    window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: error, type: 'warning' } }));
  };
  return {
    config: defaultConfig,
    draftConfig: null,
    storageRevision: 0,
    loaded: false,
    loadError: null,
    saveStatus: 'idle',
    saveError: null,

    loadConfig: async () => {
      set({ loaded: false });
      try {
        let config = await getConfig();
        let migrated = false;
        // One-time migration for clients that still return the legacy schema.
        if (!config.content_font_family?.trim()) {
          const preview = config.preview_font_family?.trim();
          const editor = config.editor_font_family?.trim();
          const content = preview && preview !== 'system-ui' ? config.preview_font_family
            : editor && editor !== 'ui-monospace' ? config.editor_font_family : defaultConfig.content_font_family;
          config = { ...config, content_font_family: content };
          migrated = true;
        }
        if (!config.ui_font_family?.trim()) {
          config = { ...config, ui_font_family: defaultConfig.ui_font_family };
          migrated = true;
        }
        if (!config.theme_id) config = { ...config, theme_id: defaultConfig.theme_id };
        if (!Array.isArray(config.custom_themes)) config = { ...config, custom_themes: [] };
        if (migrated) void saveConfig(config).catch(() => {});
        const storageRevision = get().storageRevision + Number(pathIdentity(get().config.storage_path) !== pathIdentity(config.storage_path));
        setScanRoots(config.storage_path, config.extra_folders);
        set({ config, draftConfig: null, storageRevision, loaded: true, loadError: null });
      } catch (error) {
        set({ loaded: true, loadError: String(error) });
      }
    },

    updateConfig: (partial) => {
      if (get().loadError) {
        fail(get().loadError!);
        return Promise.resolve(false);
      }
      const invalid = invalidSetting(partial);
      if (invalid) {
        fail(`Invalid setting: ${invalid}`);
        return Promise.resolve(false);
      }
      const current = get().config;
      const config = { ...(get().draftConfig ?? current), ...partial };
      const request = ++revision;
      set({ config: { ...config, storage_path: current.storage_path, extra_folders: current.extra_folders }, draftConfig: config, saveStatus: 'saving', saveError: null });
      const saved = saveQueue.then(async () => {
        try {
          await saveConfig(config);
          const active = get();
          const storageRevision = active.storageRevision + Number(pathIdentity(active.config.storage_path) !== pathIdentity(config.storage_path));
          setScanRoots(config.storage_path, config.extra_folders);
          set({
            config: request === revision ? config : { ...active.config, storage_path: config.storage_path, extra_folders: config.extra_folders },
            storageRevision,
            ...(request === revision ? { draftConfig: null, saveStatus: 'idle' as const, saveError: null } : {}),
          });
          return true;
        } catch (error) {
          if (request === revision) fail(`Settings were not saved: ${String(error)}`);
          return false;
        }
      });
      saveQueue = saved;
      return saved;
    },

    retrySave: () => get().updateConfig({}),

    // MCP 只能改白名单设置，不能改库路径；路径不一致说明载荷异常或竞态，直接忽略。
    applyExternalConfig: (config) => {
      const current = get().config;
      if (pathIdentity(current.storage_path) !== pathIdentity(config.storage_path)) return;
      set({ config, loaded: true, loadError: null });
    },
  };
});
