import { useTranslation } from 'react-i18next';
import { useNotesStore } from '../../stores/notes-store';
import { useSettingsStore } from '../../stores/settings-store';
import { parseMarkdown } from '../../services/tauri-bridge';
import { buildExportHtml, type ExportAssets } from '../../services/export-html';
import { inlineLocalImages } from '../../services/export-images';
import { getAppliedTheme, previewThemeMaps, resolveTheme } from '../../theme';
import { save } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';

interface Props {
  onClose: () => void;
  showToast: (message: string, type?: 'warning') => void;
}

const CSS = [
  '/css/typography.css', '/css/katex.min.css', '/css/theme-light.css',
  '/css/theme-dark.css', '/css/base.css', '/css/diagrams.css',
].map(encodeURI);
const SCRIPTS = [
  '/js/highlight.min.js', '/js/mermaid.min.js', '/js/plantuml-encoder.min.js',
  '/js/katex.min.js', '/js/auto-render.min.js', '/js/emoji.min.js', '/js/d3.min.js',
  '/js/markmap.min.js', '/js/markmap-view.min.js', '/js/lightense.min.js',
  '/js/theme-config.js', '/js/common.js', '/js/theme-manager.js', '/js/diagram-handler.js', '/js/app.js',
].map(encodeURI);

let cachedAssets: ExportAssets | null = null;

async function loadAssets(): Promise<ExportAssets> {
  if (cachedAssets) return cachedAssets;
  const read = async (path: string) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Cannot load export asset ${path}`);
    return response.text();
  };
  cachedAssets = {
    css: await Promise.all(CSS.map(read)),
    scripts: await Promise.all(SCRIPTS.map(read)),
  };
  return cachedAssets;
}

function themeCss(): string {
  const config = useSettingsStore.getState().config;
  const theme = getAppliedTheme()?.theme ?? resolveTheme(config);
  const light = previewThemeMaps(theme).light;
  const vars = Object.entries(light).map(([key, value]) => `${key}: ${value};`).join('\n');
  return `:root{${vars}--text-font:${config.content_font_family};--code-text-font:${config.code_font_family};}\nhtml,body{font-size:${config.preview_font_size}px;line-height:1.64;letter-spacing:0.02em;}`;
}

export function ExportMenu({ onClose, showToast }: Props) {
  const { t } = useTranslation();
  const { activeNote, activeContent } = useNotesStore();

  const getExportFilename = (title: string, ext: string) => {
    const now = new Date();
    const ts = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
    return `${title}_${ts}.${ext}`;
  };

  const exportHtml = async () => {
    if (!activeNote || !activeContent) return;
    try {
      const assets = await loadAssets();
      const parsed = await parseMarkdown(activeContent);
      const storage = useSettingsStore.getState().config.storage_path;
      const body = await inlineLocalImages(parsed, activeNote.path, storage);
      const html = buildExportHtml({
        title: activeNote.title.replace(/\.(md|markdown|txt)$/i, ''),
        body,
        assets,
        themeCss: themeCss(),
        fontFamily: useSettingsStore.getState().config.content_font_family,
        codeFontFamily: useSettingsStore.getState().config.code_font_family,
        fontSize: useSettingsStore.getState().config.preview_font_size,
      });
      const path = await save({
        filters: [{ name: 'HTML', extensions: ['html'] }],
        defaultPath: getExportFilename(activeNote.title, 'html'),
      });
      if (path) {
        await writeTextFile(path, html);
        showToast('HTML 已导出 / HTML exported');
      }
    } catch (error) {
      console.error('Export HTML failed:', error);
      showToast(`HTML 导出失败 / Export failed: ${String(error)}`, 'warning');
    }
    onClose();
  };

  const exportPdf = () => {
    if (!activeNote || !activeContent) return;
    window.dispatchEvent(new CustomEvent('preview-print-request'));
    onClose();
  };

  const exportMarkdown = async () => {
    if (!activeNote || !activeContent) return;
    try {
      const path = await save({
        filters: [{ name: 'Markdown', extensions: ['md'] }],
        defaultPath: getExportFilename(activeNote.title, 'md'),
      });
      if (path) {
        await writeTextFile(path, activeContent);
        showToast('Markdown 已导出 / Markdown exported');
      }
    } catch (error) {
      console.error('Export Markdown failed:', error);
      showToast(`Markdown 导出失败 / Export failed: ${String(error)}`, 'warning');
    }
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onPointerDown={onClose} />
      <div
        className="app-floating absolute right-4 top-12 rounded-lg px-1 py-1 z-50 min-w-40 dialog-content"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--hairline)',
          borderRadius: 'var(--radius-float)',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        {[
          { label: t('export.pdf'), run: exportPdf },
          { label: t('export.html'), run: exportHtml },
          { label: t('export.markdown'), run: exportMarkdown },
        ].map(item => (
          <button
            key={item.label}
            onClick={item.run}
            className="w-full text-left text-sm rounded-md btn-hover-transition"
            style={{ color: 'var(--text-primary)', padding: '6px 20px' }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-tertiary)'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}