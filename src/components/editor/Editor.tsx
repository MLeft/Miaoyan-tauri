import { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { EditorState, Compartment, Annotation, Transaction } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { html } from '@codemirror/lang-html';
import { json } from '@codemirror/lang-json';
import { languages } from '@codemirror/language-data';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, HighlightStyle, bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { searchKeymap } from '@codemirror/search';
import { documentRenameTarget, useNotesStore } from '../../stores/notes-store';
import { useSettingsStore } from '../../stores/settings-store';
import { useEditorStore } from '../../stores/editor-store';
import { renameNote } from '../../services/tauri-bridge';
import { smartListKeymap } from './extensions/smart-lists';
import { textFormattingKeymap, wrapSelection, toggleUnorderedList, toggleOrderedList, toggleTodoList, insertLink, insertImage, insertCodeBlock } from './extensions/text-formatting';
import { tabSnippets } from './extensions/tab-snippets';
import { wikilinks } from './extensions/wikilink';
import { imagePasteExtension } from './extensions/image-paste';
import { richPasteExtension } from './extensions/rich-paste';
import { filePasteExtension } from './extensions/file-paste';
import { runTableCommand, tableEditing, tableIsActive } from './extensions/table-edit';
import { headingCopyExtension } from './extensions/heading-copy';
import { perfReport } from '../../services/perf';
import { imagePreviewExtension } from './extensions/image-preview';
import { ContextMenu } from './ContextMenu';
import { useTranslation } from 'react-i18next';
import { cleanTypography } from '../../services/typography-cleaner';
import type { AppConfig } from '../../types';
import { restoreEditorViewState, saveEditorViewState } from './editor-view-state';
import { isJsonPath } from '../../utils/fileType';
import { JsonToolbar } from './JsonToolbar';

const historyCompartment = new Compartment();
const themeCompartment = new Compartment();
const langCompartment = new Compartment();
const syntaxHighlightingCompartment = new Compartment();
const readOnlyCompartment = new Compartment();
const externalDocumentSync = Annotation.define<boolean>();
const documentTransactionRevision = Annotation.define<number | null>();

function acceptsDocumentTransaction(path: string, transaction: Transaction, revision: number | null | undefined) {
  if (!transaction.docChanged) return true;
  const store = useNotesStore.getState();
  if (store.activeTabPath !== path) return false;
  if (transaction.annotation(externalDocumentSync)) return transaction.newDoc.toString() === store.getDocumentSession(path)?.content;
  return revision != null && store.isDocumentWritable(path) && store.getDocumentRevision(path) === revision;
}

function dispatchDocumentTransactions(path: string, transactions: readonly Transaction[], view: EditorView) {
  if (transactions.every(t => acceptsDocumentTransaction(path, t, t.annotation(documentTransactionRevision)))) view.update(transactions);
}

function documentEditingExtension(path: string, onContent: (content: string, revision: number | null) => void) {
  let revision = useNotesStore.getState().getDocumentRevision(path);
  return [
    EditorState.transactionFilter.of(t => acceptsDocumentTransaction(path, t, revision) ? t : []),
    // Undo uses filter:false; stamp even unfiltered/prebuilt transactions for the dispatch gate.
    EditorState.transactionExtender.of(() => ({ annotations: documentTransactionRevision.of(revision) })),
    EditorView.updateListener.of(update => {
      // A→B→A may need only a revision sync, with no CodeMirror text change.
      if (!update.docChanged && !update.transactions.some(t => t.annotation(externalDocumentSync))) return;
      const started = performance.now();
      const store = useNotesStore.getState();
      const content = update.state.doc.toString();
      if (update.transactions.some(t => t.docChanged && !t.annotation(externalDocumentSync)) && revision !== null) {
        store.updateDocumentContent(path, content, revision);
      }
      revision = store.getDocumentRevision(path);
      onContent(content, revision);
      const elapsed = performance.now() - started;
      if (elapsed > 16) perfReport('editor-key', elapsed, `doc=${content.length}`);
    }),
  ];
}

function getEditorTheme(isDark: boolean, config: Pick<AppConfig, 'line_height' | 'line_spacing' | 'content_font_family' | 'code_font_family' | 'editor_font_size'>) {
  // CodeMirror 官方文档：非零 letter-spacing 会强制行布局逐词测量宽度，
  // 大文档 + 折行下每次输入/滚动都显著变慢。排版收益（默认 0.5px 几乎
  // 不可见）远小于性能损失，故编辑器内始终不设置该属性；设置项保留，
  // 仅在值大于 0 时提示用户
  const contentStyle: Record<string, string> = {
    fontFamily: config.content_font_family,
    padding: '16px 0',
    caretColor: 'var(--editor-text)',
  };
  return EditorView.theme({
    '&': {
      height: '100%',
      fontSize: `${config.editor_font_size}px`,
      color: 'var(--editor-text)',
      backgroundColor: 'var(--editor-bg)',
    },
    '.cm-content': contentStyle,
    '.cm-line': {
      padding: `0 20px ${config.line_spacing}px 20px`,
      lineHeight: String(config.line_height),
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      border: 'none',
      color: 'var(--text-tertiary)',
      opacity: 0.55,
      fontSize: '11px',
      paddingRight: '8px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: 'var(--text-secondary)',
      opacity: 0.85,
    },
    '&.cm-focused .cm-cursor': {
      borderLeftColor: 'var(--editor-text)',
      borderLeftWidth: '1px',
    },
    '.cm-activeLine': {
      backgroundColor: 'var(--active-line)',
    },
    '.cm-selectionBackground': {
      backgroundColor: 'var(--list-selection-bg)',
    },
    '&.cm-focused .cm-selectionBackground': {
      backgroundColor: 'var(--list-selection-bg)',
    },
    '.cm-header-1, .cm-header-2, .cm-header-3': {
      color: 'var(--syntax-title)',
      fontWeight: 'bold',
      letterSpacing: '0.05em',
    },
    '.cm-header-4, .cm-header-5, .cm-header-6': {
      color: 'var(--syntax-title)',
      fontWeight: 'bold',
    },
    '.cm-link': {
      color: 'var(--syntax-link)',
    },
    '.cm-url': {
      color: 'var(--syntax-link)',
    },
    '.cm-list': {
      color: 'var(--syntax-list)',
    },
    '.cm-meta': {
      color: 'var(--syntax-html)',
    },
    '.cm-comment': {
      color: 'var(--editor-markup)',
    },
  }, { dark: isDark });
}

function getSyntaxHighlighting(codeFontFamily: string, jsonFile = false) {
  // 一个非 fallback 高亮器会取代默认高亮器；必须合并规则，
  // 否则设置代码字体会让整个编辑器失去原有语法着色。
  return syntaxHighlighting(HighlightStyle.define([
    ...defaultHighlightStyle.specs,
    ...(jsonFile ? [
      { tag: tags.propertyName, color: 'var(--syntax-title)' },
      { tag: tags.string, color: 'var(--syntax-link)' },
      { tag: tags.number, color: 'var(--syntax-gold)' },
      { tag: tags.bool, color: 'var(--accent-icon)', fontWeight: '600' },
      { tag: tags.null, color: 'var(--syntax-list)', fontStyle: 'italic' },
      { tag: [tags.separator, tags.brace, tags.squareBracket], color: 'var(--editor-markup)' },
    ] : []),
    { tag: tags.monospace, fontFamily: codeFontFamily },
  ]));
}

export function Editor() {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // 窄订阅：避免 store 其他字段（openTabs 等）变化引发编辑器重渲染
  const activeNote = useNotesStore((s) => s.activeNote);
  const activeContent = useNotesStore((s) => s.activeContent);
  const activeRevision = useNotesStore((s) => s.getDocumentRevision(s.activeTabPath ?? ''));
  const activeIdentity = useNotesStore((s) => s.getDocumentSession(s.activeTabPath ?? '')?.identity ?? null);
  const { t } = useTranslation();
  const readOnly = useNotesStore((s) => s.activeDocumentReadOnly);
  const encodingReadOnly = useNotesStore((s) => s.activeDocumentEncoding);
  const config = useSettingsStore((s) => s.config);
  // 窄订阅：editorScrollLine 每个滚动帧都变，全量订阅会让编辑器在滚动时逐帧重渲染
  const setEditorScrollLine = useEditorStore((s) => s.setEditorScrollLine);
  // Suppress editor→preview sync while preview is driving editor scroll
  const suppressEditorSync = useRef(false);
  const scrollRafRef = useRef<number | null>(null);
  const scrollResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 编辑器自身产出的最新内容：用于跳过自己触发的 activeContent 同步，
  // 避免每次按键都对全文做 toString 比较
  const lastEditorContentRef = useRef<string>('');
  const lastEditorRevisionRef = useRef<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; visible: boolean; inTable: boolean }>({ x: 0, y: 0, visible: false, inTable: false });
  const [title, setTitle] = useState('');

  const isDark = config.theme === 'dark' ||
    (config.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const isHtmlFile = !!activeNote && /\.(html|htm)$/i.test(activeNote.path);
  const isJsonFile = !!activeNote && isJsonPath(activeNote.path);
  // 超大 HTML（如 graphify 生成的依赖图，可达数 MB）不进 CodeMirror，
  // 否则语法高亮/折行会把主线程卡死，只保留预览
  const HTML_EDIT_LIMIT = 512 * 1024;
  const isHugeHtml = isHtmlFile && activeContent.length > HTML_EDIT_LIMIT;

  // Layout cleanup captures scroll before React detaches the editor in preview mode.
  useLayoutEffect(() => {
    if (!editorRef.current || isHugeHtml) return;

    const state = EditorState.create({
      doc: activeContent,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        historyCompartment.of(history()),
        indentOnInput(),
        bracketMatching(),
        // 不启用 highlightSelectionMatches：它每次光标移动都全文扫描匹配项，
        // 大文档下会明显拖慢输入
        langCompartment.of(isJsonFile ? json() : isHtmlFile ? html() : markdown({ base: markdownLanguage, codeLanguages: languages })),
        ...(isJsonFile ? [indentUnit.of('    ')] : []),
        syntaxHighlightingCompartment.of(getSyntaxHighlighting(config.code_font_family, isJsonFile)),
        ...(isJsonFile ? [] : [
          tabSnippets(),
          wikilinks(),
          richPasteExtension(),
          tableEditing(),
          headingCopyExtension(),
        ]),
        filePasteExtension(() => activeNote?.path ?? null),
        imagePasteExtension(() => activeNote?.path ?? null, view => viewRef.current === view),
        imagePreviewExtension(() => activeNote?.path ?? null),
        keymap.of([
          ...(isJsonFile ? [] : [...smartListKeymap, ...textFormattingKeymap]),
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        themeCompartment.of(getEditorTheme(isDark, config)),
        EditorView.lineWrapping,
        readOnlyCompartment.of([
          EditorState.readOnly.of(useNotesStore.getState().activeDocumentReadOnly),
          EditorView.editable.of(!useNotesStore.getState().activeDocumentReadOnly),
        ]),
        documentEditingExtension(activeNote?.path ?? '', (content, revision) => {
          lastEditorContentRef.current = content;
          lastEditorRevisionRef.current = revision;
        }),
        EditorView.updateListener.of((update) => {
          if ((update.geometryChanged || update.viewportChanged) && !suppressEditorSync.current) {
            // RAF-throttle to avoid flooding preview with scroll messages
            if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
            scrollRafRef.current = requestAnimationFrame(() => {
              scrollRafRef.current = null;
              const view = update.view;
              const store = useNotesStore.getState();
              if (viewRef.current !== view || store.getDocumentSession(store.activeTabPath ?? '')?.identity !== activeIdentity) return;
              const pos = view.elementAtHeight(view.scrollDOM.scrollTop);
              const line = view.state.doc.lineAt(pos.from).number;
              // 仅行号变化时更新 store，避免滚动每帧触发订阅组件重渲染
              if (useEditorStore.getState().editorScrollLine !== line) {
                setEditorScrollLine(line);
              }
            });
          }
        }),
      ],
    });

    const view = new EditorView({
      ...restoreEditorViewState(activeIdentity, state, historyCompartment),
      parent: editorRef.current,
      dispatchTransactions: (transactions, view) => dispatchDocumentTransactions(activeNote?.path ?? '', transactions, view),
    });
    viewRef.current = view;
    lastEditorContentRef.current = activeContent;
    lastEditorRevisionRef.current = activeRevision;

    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      if (scrollResetRef.current !== null) clearTimeout(scrollResetRef.current);
      scrollRafRef.current = null;
      scrollResetRef.current = null;
      suppressEditorSync.current = false;
      saveEditorViewState(activeIdentity, view);
      view.destroy();
      viewRef.current = null;
    };
  }, [activeNote?.id, activeNote?.path, activeIdentity, isHugeHtml]);

  // Update content when active note changes (external)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    // 编辑器自己产生的内容变更直接跳过，无需全文 toString 比较
    if (activeContent === lastEditorContentRef.current && activeRevision === lastEditorRevisionRef.current) return;
    const current = view.state.doc.toString();
    view.dispatch({
      changes: current !== activeContent ? { from: 0, to: current.length, insert: activeContent } : undefined,
      annotations: [externalDocumentSync.of(true), Transaction.addToHistory.of(false)],
    });
  }, [activeContent, activeRevision, activeIdentity]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: readOnlyCompartment.reconfigure([
      EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
    ]) });
  }, [readOnly]);

  // Update theme & spacing
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: [
      themeCompartment.reconfigure(getEditorTheme(isDark, config)),
      syntaxHighlightingCompartment.reconfigure(getSyntaxHighlighting(config.code_font_family, isJsonFile)),
    ] });
  }, [isDark, config.line_height, config.line_spacing, config.content_font_family, config.code_font_family, config.editor_font_size, isJsonFile]);

  // TOC / Preview → Editor scroll, sharing one cancellable echo-suppression reset.
  useEffect(() => {
    const handler = (e: Event) => {
      const view = viewRef.current;
      if (!view) return;
      const line = (e as CustomEvent).detail.line as number;
      const lineNum = Math.max(1, Math.min(Math.round(line), view.state.doc.lines));
      const lineInfo = view.state.doc.line(lineNum);
      suppressEditorSync.current = true;
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
      if (scrollResetRef.current !== null) clearTimeout(scrollResetRef.current);
      view.dispatch({
        effects: EditorView.scrollIntoView(lineInfo.from, { y: 'start', yMargin: 0 }),
      });
      scrollResetRef.current = setTimeout(() => {
        scrollResetRef.current = null;
        suppressEditorSync.current = false;
      }, 500);
    };
    window.addEventListener('editor-scroll-to-line', handler);
    window.addEventListener('preview-scroll-to-line', handler);
    return () => {
      window.removeEventListener('editor-scroll-to-line', handler);
      window.removeEventListener('preview-scroll-to-line', handler);
    };
  }, []);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const view = viewRef.current;
    let inTable = false;
    if (view) {
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos != null) {
        view.dispatch({ selection: { anchor: pos } });
        inTable = tableIsActive(view.state);
      }
    }
    setContextMenu({ x: e.clientX, y: e.clientY, visible: true, inTable });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(prev => ({ ...prev, visible: false }));
  };

  const cleanTypographyInView = (view: EditorView) => {
    const current = view.state.doc.toString();
    const next = cleanTypography(current);
    if (next === current) return;
    view.dispatch({ changes: { from: 0, to: current.length, insert: next } });
    window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: '排版已清理 / Typography cleaned' } }));
  };

  const handleContextMenuAction = (action: string) => {
    const view = viewRef.current;
    if (!view) return;

    switch (action) {
      case 'bold': wrapSelection(view, '**', '**'); break;
      case 'italic': wrapSelection(view, '*', '*'); break;
      case 'strikethrough': wrapSelection(view, '~~', '~~'); break;
      case 'inlineCode': wrapSelection(view, '`', '`'); break;
      case 'unorderedList': toggleUnorderedList(view); break;
      case 'orderedList': toggleOrderedList(view); break;
      case 'todo': toggleTodoList(view); break;
      case 'link': insertLink(view); break;
      case 'image': insertImage(view); break;
      case 'codeBlock': insertCodeBlock(view); break;
      case 'cleanTypography': cleanTypographyInView(view); break;
      case 'formatTable': case 'addTableRow': case 'deleteTableRow': case 'addTableColumn': case 'deleteTableColumn': runTableCommand(view, action); break;
    }
  };

  useEffect(() => {
    const clean = () => {
      const view = viewRef.current;
      if (!view || isJsonPath(useNotesStore.getState().activeTabPath ?? '') || !useNotesStore.getState().isDocumentWritable(useNotesStore.getState().activeTabPath ?? '')) return;
      cleanTypographyInView(view);
    };
    const undoOutsideEditor = () => {
      const view = viewRef.current;
      if (view && useNotesStore.getState().isDocumentWritable(useNotesStore.getState().activeTabPath ?? '')) undo(view);
    };
    window.addEventListener('editor-clean-typography', clean);
    window.addEventListener('editor-undo', undoOutsideEditor);
    return () => {
      window.removeEventListener('editor-clean-typography', clean);
      window.removeEventListener('editor-undo', undoOutsideEditor);
    };
  }, []);

  // Sync title state when activeNote changes
  useEffect(() => {
    setTitle(activeNote?.title ?? '');
  }, [activeNote?.title]);

  // Focus the CodeMirror editor when sidebar rename completes
  useEffect(() => {
    const handler = () => viewRef.current?.focus();
    window.addEventListener('editor-focus', handler);
    return () => window.removeEventListener('editor-focus', handler);
  }, []);

  const handleTitleCommit = useCallback(async () => {
    const trimmed = title.trim();
    if (!trimmed || !activeNote || trimmed === activeNote.title || trimmed === activeNote.title.replace(/\.(md|markdown|txt|json)$/i, '')) return;
    try {
      const renamed = await useNotesStore.getState().withDocumentPathChange(activeNote.path, false, async () => {
        const newPath = await renameNote(activeNote.path, trimmed);
        const newFileName = newPath.split(/[\\/]/).pop() ?? trimmed;
        useNotesStore.getState().applyNotePathChange(activeNote.path, newPath, newFileName);
      }, [{ path: documentRenameTarget(activeNote.path, trimmed), directory: false }]);
      if (!renamed) setTitle(activeNote.title);
    } catch (err) {
      console.error('Failed to rename note:', err);
      setTitle(activeNote.title);
    }
  }, [title, activeNote]);

  const handleTitleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      (e.target as HTMLInputElement).blur();
    }
  }, []);

  const replaceJsonContent = useCallback((text: string) => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    view.focus();
  }, []);

  if (!activeNote) {
    return (
      <div className="h-full flex items-center justify-center empty-state" style={{ backgroundColor: 'var(--bg-secondary)' }}>
        <div className="text-center">
          <p className="text-4xl font-light" style={{ color: 'var(--text-primary)' }}>MiaoYan</p>
          <p className="text-sm mt-2" style={{ color: 'var(--text-tertiary)' }}>{t('editor.selectNote')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-hidden relative flex flex-col" onContextMenu={handleContextMenu}>
      {/* Title editor */}
      <input
        type="text"
        value={title}
        readOnly={readOnly}
        aria-readonly={readOnly}
        onChange={(e) => setTitle(e.target.value.split(String.fromCharCode(10))[0].replace(String.fromCharCode(13), ''))}
        onBlur={handleTitleCommit}
        onKeyDown={handleTitleKeyDown}
        className="w-full border-none bg-transparent outline-none"
        style={{
          fontSize: `${config.title_font_size}px`,
          fontWeight: 600,
          padding: '12px 20px',
          color: 'var(--text-primary)',
        }}
      />
      {encodingReadOnly && <div role="status" className="px-5 text-xs" style={{ color: 'var(--text-tertiary)' }}>非 UTF-8 笔记（{encodingReadOnly}），只读打开 / Non-UTF-8 note ({encodingReadOnly}), read-only</div>}
      {readOnly && !encodingReadOnly && <div role="status" className="px-5 text-xs" style={{ color: 'var(--text-tertiary)' }}>文档处理中（只读） / Document busy (read-only)</div>}
      {isJsonFile && <JsonToolbar
        content={activeContent}
        readOnly={readOnly}
        getContent={() => viewRef.current?.state.doc.toString() ?? activeContent}
        onChange={replaceJsonContent}
      />}
      {isHugeHtml ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="text-center text-sm px-8" style={{ color: 'var(--text-tertiary)' }}>
            <p style={{ fontSize: '28px', marginBottom: '8px' }}>⚠️</p>
            <p>HTML 文件过大（超过 512 KB），不提供编辑</p>
            <p className="mt-1">请使用右侧预览，或点击右上角按钮在浏览器中打开</p>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0" ref={editorRef} />
      )}
      {!isJsonFile && <ContextMenu
        x={contextMenu.x}
        y={contextMenu.y}
        visible={contextMenu.visible}
        onClose={handleCloseContextMenu}
        onAction={handleContextMenuAction}
        inTable={contextMenu.inTable}
      />}
    </div>
  );
}
