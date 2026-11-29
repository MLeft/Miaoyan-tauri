import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { saveAttachment } from '../../../services/tauri-bridge';
import { useNotesStore } from '../../../stores/notes-store';

const VIDEO = /^(mp4|webm|mov|m4v|ogv)$/i;
const AUDIO = /^(mp3|wav|m4a|ogg|flac)$/i;

export function filePasteExtension(getNotePath: () => string | null): Extension {
  const warn = (message: string) => window.dispatchEvent(new CustomEvent('show-toast', { detail: { type: 'warning', message } }));
  return EditorView.domEventHandlers({
    paste(event: ClipboardEvent, view: EditorView) {
      const items = event.clipboardData?.items;
      if (!items) return false;
      const files = Array.from(items)
        .filter(item => item.kind === 'file' && !item.type.startsWith('image/'))
        .map(item => item.getAsFile())
        .filter((file): file is File => !!file);
      if (!files.length) return false;
      const notePath = getNotePath();
      if (!notePath || !useNotesStore.getState().isDocumentWritable(notePath)) return false;
      event.preventDefault();
      for (const file of files) {
        void (async () => {
          try {
            const buffer = await file.arrayBuffer();
            const url = await saveAttachment(notePath, file.name || 'attachment', Array.from(new Uint8Array(buffer)));
            if (useNotesStore.getState().activeTabPath !== notePath) return;
            const ext = file.name.split('.').pop() ?? '';
            const markdown = VIDEO.test(ext) || AUDIO.test(ext) ? `![](${url})` : `[${file.name}](${url})`;
            const { from, to } = view.state.selection.main;
            view.dispatch({ changes: { from, to, insert: markdown }, selection: { anchor: from + markdown.length } });
          } catch (error) {
            warn(`附件保存失败 / Attachment failed: ${String(error)}`);
          }
        })();
      }
      return true;
    },
  });
}
