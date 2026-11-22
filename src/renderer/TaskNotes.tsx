import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { baseKeymap } from "prosemirror-commands";
import { closeHistory, history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { Fragment, Schema, Slice, type Node } from "prosemirror-model";
import { EditorState, NodeSelection, TextSelection, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import "prosemirror-view/style/prosemirror.css";
import type { MemoAttachment, TaskNoteImagePosition, TaskNoteEdit } from "../shared/memo";

export interface TaskNotesValue {
  text: string;
  images: TaskNoteImagePosition[];
}
export interface TaskNotesHandle {
  insertImages: (files: File[]) => void;
  uploads: (images: TaskNoteImagePosition[]) => Promise<TaskNoteEdit["uploads"]>;
}
interface NoteImage {
  src: string;
  name: string;
}

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "inline*", parseDOM: [{ tag: "p" }], toDOM: () => ["p", 0] },
    text: { group: "inline" },
    image: {
      group: "inline",
      inline: true,
      atom: true,
      draggable: true,
      attrs: { id: {}, src: {}, alt: {}, title: {} },
      toDOM: ({ attrs }) => ["img", {
        "data-note-image": attrs.id,
        src: attrs.src,
        alt: attrs.alt,
        title: attrs.title,
      }],
    },
  },
});

function readDocument(doc: Node): TaskNotesValue {
  let text = "";
  const images: TaskNoteImagePosition[] = [];
  doc.forEach((paragraph, _offset, index) => {
    if (index) text += "\n";
    paragraph.forEach(node => {
      if (node.isText) text += node.text ?? "";
      else images.push({ id: node.attrs.id, offset: text.length });
    });
  });
  return { text, images };
}

function makeDocument(value: TaskNotesValue, images: Map<string, NoteImage>, previewLabel: string): Node {
  let lineStart = 0;
  let imageIndex = 0;
  const paragraphs = value.text.split("\n").map(line => {
    const content: Node[] = [];
    let localOffset = 0;
    const lineEnd = lineStart + line.length;
    while (imageIndex < value.images.length && value.images[imageIndex].offset <= lineEnd) {
      const { id, offset } = value.images[imageIndex++];
      const image = images.get(id);
      if (!image) continue;
      const before = line.slice(localOffset, offset - lineStart);
      if (before) content.push(schema.text(before));
      content.push(schema.nodes.image.create({ id, src: image.src, alt: image.name, title: previewLabel }));
      localOffset = offset - lineStart;
    }
    if (line.length > localOffset) content.push(schema.text(line.slice(localOffset)));
    lineStart = lineEnd + 1;
    return schema.nodes.paragraph.create(null, content);
  });
  return schema.nodes.doc.create(null, paragraphs);
}

function pasteTransaction(view: EditorView) {
  const transaction = view.state.tr;
  if (!view.hasFocus()) return transaction.setSelection(TextSelection.atEnd(transaction.doc));
  const selection = view.dom.ownerDocument.getSelection();
  if (selection?.anchorNode && selection.focusNode &&
      view.dom.contains(selection.anchorNode) && view.dom.contains(selection.focusNode)) {
    // The paste listener can run before ProseMirror processes selectionchange.
    const anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset);
    const head = view.posAtDOM(selection.focusNode, selection.focusOffset);
    return transaction.setSelection(TextSelection.between(transaction.doc.resolve(anchor), transaction.doc.resolve(head)));
  }
  return transaction;
}

function deleteAdjacentImage(direction: -1 | 1): Command {
  return (state, dispatch) => {
    const selection = state.selection;
    if (selection instanceof NodeSelection && selection.node.type === schema.nodes.image) {
      dispatch?.(closeHistory(state.tr.deleteSelection()).scrollIntoView());
      return true;
    }
    const { $from, empty } = selection;
    if (!empty) return false;
    const node = direction < 0 ? $from.nodeBefore : $from.nodeAfter;
    if (node?.type !== schema.nodes.image) return false;
    const from = direction < 0 ? $from.pos - node.nodeSize : $from.pos;
    dispatch?.(closeHistory(state.tr.delete(from, from + node.nodeSize)).scrollIntoView());
    return true;
  };
}

export default function TaskNotes({
  initial, files, onChange, onPreview, label, placeholder, previewLabel, more, less, ref,
}: {
  initial: TaskNotesValue;
  files: MemoAttachment[];
  onChange: (value: TaskNotesValue) => void;
  onPreview: (image: NoteImage) => void;
  label: string;
  placeholder: string;
  previewLabel: string;
  more: string;
  less: string;
  ref?: Ref<TaskNotesHandle>;
}) {
  const mount = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const draftFiles = useRef(new Map<string, { file: File; src: string }>());
  const initialContent = useRef({ initial, files, placeholder, previewLabel });
  const callbacks = useRef({ onChange, onPreview });
  callbacks.current = { onChange, onPreview };
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [hasImages, setHasImages] = useState(initial.images.length > 0);
  const collapsed = overflowing && !expanded && !hasImages;

  useImperativeHandle(ref, () => ({
    insertImages(files) {
      const view = editor.current;
      if (!view) return;
      const nodes = files.map(file => {
        const id = crypto.randomUUID();
        const src = URL.createObjectURL(file);
        draftFiles.current.set(id, { file, src });
        return schema.nodes.image.create({ id, src, alt: file.name, title: previewLabel });
      });
      const slice = new Slice(Fragment.fromArray(nodes), 0, 0);
      view.dispatch(closeHistory(pasteTransaction(view).replaceSelection(slice)).scrollIntoView());
      view.focus();
    },
    async uploads(images) {
      const files = [...new Set(images.map(image => image.id))].flatMap(id => {
        const draft = draftFiles.current.get(id);
        return draft ? [{ id, file: draft.file }] : [];
      });
      return Promise.all(files.map(async ({ id, file }) => ({
        id,
        name: file.name || "screenshot.png",
        bytes: new Uint8Array(await file.arrayBuffer()),
      })));
    },
  }), [previewLabel]);

  useLayoutEffect(() => {
    if (!mount.current) return;
    const { initial, files, placeholder, previewLabel } = initialContent.current;
    const images = new Map(files.map(file => [file.id, {
      name: file.name,
      src: `telldo-memo://attachment/${file.id}`,
    }]));
    const view = new EditorView(mount.current, {
      state: EditorState.create({
        doc: makeDocument(initial, images, previewLabel),
        plugins: [
          history(),
          keymap({
            "Mod-z": undo, "Mod-Shift-z": redo, "Mod-y": redo,
            Backspace: deleteAdjacentImage(-1), Delete: deleteAdjacentImage(1),
          }),
          keymap(baseKeymap),
        ],
      }),
      attributes: {
        class: "task-notes-text",
        id: "task-notes-editor",
        role: "textbox",
        tabindex: "0",
        "aria-labelledby": "task-notes-label",
        "aria-multiline": "true",
        "aria-placeholder": placeholder,
        "data-placeholder": placeholder,
      },
      dispatchTransaction(transaction) {
        view.updateState(view.state.apply(transaction));
        if (transaction.docChanged) {
          const value = readDocument(view.state.doc);
          view.dom.classList.toggle("empty-note", !value.text && !value.images.length);
          setHasImages(value.images.length > 0);
          callbacks.current.onChange(value);
        }
      },
      handlePaste(view, event) {
        // Keep text pasted from another app as text; external HTML is not part
        // of the note format. Clipboard image files are handled by the dialog.
        const text = event.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n");
        if (text) {
          const doc = makeDocument({ text, images: [] }, images, previewLabel);
          view.dispatch(pasteTransaction(view).replaceSelection(new Slice(doc.content, 1, 1)).scrollIntoView());
        }
        return true;
      },
      handleDoubleClickOn(_view, _pos, node, _nodePos, _event, direct) {
        if (!direct || node.type !== schema.nodes.image) return false;
        callbacks.current.onPreview({ src: node.attrs.src, name: node.attrs.alt });
        return true;
      },
    });
    editor.current = view;
    view.dom.classList.toggle("empty-note", !initial.text && !initial.images.length);
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(view.dom).lineHeight);
      setOverflowing(view.dom.scrollHeight > lineHeight * 10 + 2);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(view.dom);
    measure();
    return () => {
      observer.disconnect();
      view.destroy();
      editor.current = null;
      for (const image of draftFiles.current.values()) URL.revokeObjectURL(image.src);
      draftFiles.current.clear();
    };
  }, []);

  return (
    <section className="task-notes">
      <span id="task-notes-label" className="task-notes-label" onClick={() => editor.current?.focus()}>{label}</span>
      <div ref={mount} className={collapsed ? "task-notes-collapsed" : undefined} onFocus={() => setExpanded(true)} />
      {overflowing && !hasImages && (
        <button className="task-notes-toggle" type="button" aria-controls="task-notes-editor" aria-expanded={expanded}
          onClick={() => setExpanded(current => !current)}>{expanded ? less : more}</button>
      )}
    </section>
  );
}
