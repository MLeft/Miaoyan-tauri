import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

/** Copying a single heading line yields its words, without leading # marks. */
export function headingCopyExtension(): Extension {
  return EditorView.domEventHandlers({
    copy(event: ClipboardEvent, view: EditorView) {
      const selection = view.state.selection.main;
      if (selection.empty) return false;
      const text = view.state.sliceDoc(selection.from, selection.to);
      if (!/^#{1,6}\s+/.test(text) || text.includes('\n')) return false;
      event.preventDefault();
      event.clipboardData?.setData('text/plain', text.replace(/^#{1,6}\s+/, ''));
      return true;
    },
  });
}
