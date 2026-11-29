import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { richClipboardMarkdown } from '../../../services/rich-paste';

/** Prefer clean Markdown when the clipboard carries real rich HTML. Images
 * stay with image-paste so they are saved locally instead of hot-linked. */
export function richPasteExtension(): Extension {
  return EditorView.domEventHandlers({
    paste(event: ClipboardEvent, view: EditorView) {
      if (view.state.readOnly) return false;
      const items = event.clipboardData?.items;
      if (items) for (const item of items) if (item.type.startsWith('image/')) return false;
      const html = event.clipboardData?.getData('text/html');
      const markdown = richClipboardMarkdown(html);
      if (!markdown) return false;
      event.preventDefault();
      view.dispatch(view.state.replaceSelection(markdown));
      return true;
    },
  });
}
