import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import { useTranslation } from 'react-i18next';
import { useNotesStore } from '../../stores/notes-store';
import { useSettingsStore } from '../../stores/settings-store';
import { parseMarkdown } from '../../services/tauri-bridge';

const PPT_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/ppt/dist/reveal.css">
<link rel="stylesheet" href="/ppt/dist/theme/white.css" id="theme">
<link rel="stylesheet" href="/ppt/plugin/highlight/monokai.css">
<link rel="stylesheet" href="/css/katex.min.css">
<link rel="stylesheet" href="/css/base.css">
<script src="/js/katex.min.js"></script>
<script src="/js/auto-render.min.js"></script>
<script src="/js/mermaid.min.js"></script>
<style>
.reveal { font-size: 32px; }
.reveal h1 { font-size: 2em; }
.reveal h2 { font-size: 1.5em; }
.reveal h3 { font-size: 1.2em; }
.reveal pre { font-size: 0.55em; }
.reveal code { font-size: 0.9em; }
.reveal ul, .reveal ol { text-align: left; }
.reveal section { padding: 20px; }
.youtube-embed { width: 100%; max-width: 720px; aspect-ratio: 16/9; border: 0; }
@media print {
  .reveal .slides section { page-break-after: always; }
  .reveal .controls, .reveal .progress { display: none !important; }
}
</style>
</head>
<body>
<div class="reveal">
  <div class="slides" id="slides"></div>
</div>
<script src="/ppt/dist/reveal.js"></script>
<script src="/ppt/plugin/highlight/highlight.js"></script>
<script>
var deck = null;

function decorateEmbeds() {
  document.querySelectorAll('.slides a[href]').forEach(function(anchor) {
    var href = anchor.getAttribute('href') || '';
    if (!/^https?:\\/\\/(?:www\\.)?(?:youtube\\.com\\/watch\\?v=|youtu\\.be\\/|youtube\\.com\\/shorts\\/)/i.test(href)) return;
    if ((anchor.textContent || '').trim() !== href) return;
    var id = '';
    try {
      var url = new URL(href);
      if (url.hostname.includes('youtu.be')) id = url.pathname.slice(1).split('/')[0];
      else if (url.pathname.startsWith('/shorts/')) id = url.pathname.split('/')[2] || '';
      else id = url.searchParams.get('v') || '';
    } catch (_) { return; }
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return;
    var frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + id;
    frame.className = 'youtube-embed';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'no-referrer';
    anchor.replaceWith(frame);
  });
  document.querySelectorAll('pre code.language-mermaid').forEach(function(code) {
    var div = document.createElement('div');
    div.className = 'mermaid';
    div.textContent = code.textContent;
    var pre = code.closest('pre');
    (pre || code).replaceWith(div);
  });
}

function renderDiagrams() {
  if (!window.mermaid) return;
  try {
    mermaid.initialize({ startOnLoad: false, theme: document.documentElement.dataset.dark === '1' ? 'dark' : 'base' });
    mermaid.run({ nodes: document.querySelectorAll('.mermaid') }).catch(function() {});
  } catch (_) {}
}

function setSlides(slidesHtml, isDark) {
  document.documentElement.dataset.dark = isDark ? '1' : '0';
  document.getElementById('slides').innerHTML = slidesHtml;
  document.getElementById('theme').href = isDark ? '/ppt/dist/theme/night.css' : '/ppt/dist/theme/white.css';
  decorateEmbeds();
  if (deck) deck.destroy();
  deck = new Reveal({
    hash: false,
    controls: true,
    progress: true,
    center: true,
    transition: 'slide',
    plugins: [RevealHighlight]
  });
  deck.initialize().then(function() {
    try {
      renderMathInElement(document.querySelector('.reveal'), {
        delimiters: [
          {left: '$$', right: '$$', display: true},
          {left: '$', right: '$', display: false}
        ],
        throwOnError: false
      });
    } catch(e) {}
    renderDiagrams();
  });
}
</script>
</body>
</html>`;

interface Props {
  onClose: () => void;
}

export function PresentationMode({ onClose }: Props) {
  const { t } = useTranslation();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { activeContent, activeNote } = useNotesStore();
  const { config } = useSettingsStore();

  const isDark = config.theme === 'dark' ||
    (config.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    if (!activeNote || !activeContent) return;
    const convertToSlides = async () => {
      const sections = activeContent.split(/\n---\n/);
      const slidesHtml = await Promise.all(sections.map(async section => `<section>${DOMPurify.sanitize(await parseMarkdown(section.trim()), { ADD_TAGS: ['iframe'], ADD_ATTR: ['allowfullscreen', 'allow', 'frameborder', 'referrerpolicy'], FORBID_TAGS: ['script', 'object', 'embed', 'base', 'meta', 'link', 'form'] })}</section>`));
      const iframe = iframeRef.current;
      try { (iframe?.contentWindow as any)?.setSlides?.(slidesHtml.join('\n'), isDark); } catch { /* sandbox not ready */ }
    };
    const timer = setTimeout(convertToSlides, 500);
    return () => clearTimeout(timer);
  }, [activeContent, activeNote?.id, isDark]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-black">
      <button
        onClick={() => { try { (iframeRef.current?.contentWindow as any)?.print(); } catch { /* ignore */ } }}
        className="absolute top-4 right-14 z-50 text-white/60 hover:text-white text-sm"
        title={t('export.pdf')}
      >
        PDF
      </button>
      <button onClick={onClose} className="absolute top-4 right-4 z-50 text-white/50 hover:text-white text-2xl" title="Exit presentation (Esc)">
        &times;
      </button>
      <iframe
        ref={iframeRef}
        srcDoc={PPT_HTML}
        className="w-full h-full border-none"
        sandbox="allow-scripts allow-same-origin"
        title="presentation"
      />
    </div>
  );
}