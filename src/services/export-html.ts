export interface ExportAssets {
  css: string[];
  scripts: string[];
}

export interface ExportHtmlInput {
  title: string;
  body: string;
  assets: ExportAssets;
  themeCss: string;
  fontFamily: string;
  codeFontFamily?: string;
  fontSize: number;
}

const escapeScript = (code: string) => code.replace(/<\/script/gi, '<\\/script');

/** Remove a leading H1 that merely repeats the document title. */
export function stripDuplicateTitle(html: string, title: string): string {
  const normalized = title.trim();
  const match = html.match(/^\s*<h1[^>]*>([\s\S]*?)<\/h1>\s*/i);
  if (!match) return html;
  const text = match[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
  return text === normalized ? html.slice(match[0].length) : html;
}

export function buildExportHtml(input: ExportHtmlInput): string {
  const body = stripDuplicateTitle(input.body, input.title);
  const css = input.assets.css.join('\n');
  const scripts = input.assets.scripts.map(code => `<script>${escapeScript(code)}</script>`).join('\n');
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="initial-scale=1.0" />
<title>${input.title.replace(/</g, '&lt;')}</title>
<style>
${input.themeCss}
:root { --text-font: ${JSON.stringify(input.fontFamily)}; --code-text-font: ${JSON.stringify(input.codeFontFamily ?? 'Menlo, monospace')}; }
html, body { background: var(--bg-color); color: var(--text-color); margin: 0; padding: 0; }
body { font-family: var(--text-font), -apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif; }
#write { max-width: 760px; margin: 0 auto; padding: 40px 24px 80px; }
${css}
</style>
</head>
<body>
<div class="markdown-body heti" id="write">
<h1 class="export-title">${input.title.replace(/</g, '&lt;')}</h1>
${body}
</div>
${scripts}
<script>
document.addEventListener('DOMContentLoaded', function() {
  if (window.MiaoYanCommon) {
    MiaoYanCommon.initializeCore();
    MiaoYanCommon.onDOMReady(function() {
      MiaoYanCommon.setupHeaderAnchors();
      MiaoYanCommon.setupYouTubeEmbeds?.();
      MiaoYanCommon.optimizeImages();
      MiaoYanCommon.setupImageZoom();
      if (window.DiagramHandler) DiagramHandler.initializeAll();
      if (window.renderMathInElement) {
        renderMathInElement(document.body, { delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ], processEscapes: true });
      }
    });
  }
});
</script>
</body>
</html>`;
}