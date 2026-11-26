import {
  forwardRef,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { indentUnit, syntaxHighlighting } from "@codemirror/language";
import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";

const draftLimit = 12000;
const frame =
  "attempt-frame w-full border-y bg-card text-[0.92rem] leading-relaxed focus-within:border-primary sm:rounded-xl sm:border";

export type EditorMark = { text: string; line: number };
export type AttemptEditorHandle = {
  goToLine: (line: number) => void;
  focus: () => void;
};

const editing = [
  indentUnit.of("    "),
  EditorState.tabSize.of(4),
  syntaxHighlighting(classHighlighter),
  history(),
  lineNumbers(),
  highlightActiveLine(),
  highlightActiveLineGutter(),
  keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
  EditorView.lineWrapping,
  EditorView.theme({
    "&": {
      minHeight: "14rem",
      maxHeight: "min(60vh, 34rem)",
      fontSize: "inherit",
      backgroundColor: "transparent",
    },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "var(--font-mono)",
      lineHeight: "1.65",
    },
    ".cm-content": { padding: "0.75rem 0", fontVariantLigatures: "none" },
    ".cm-line": { padding: "0 0.9rem 0 0.6rem" },
    ".cm-gutters": {
      backgroundColor: "transparent",
      border: "none",
      color: "hsl(var(--muted-foreground))",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      padding: "0 0.5rem 0 0.9rem",
      minWidth: "2.4rem",
    },
    ".cm-activeLine": { backgroundColor: "hsl(var(--accent) / 0.55)" },
    ".cm-activeLineGutter": {
      backgroundColor: "hsl(var(--accent) / 0.55)",
      color: "hsl(var(--accent-foreground))",
      fontWeight: "600",
    },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
      backgroundColor: "hsl(var(--primary) / 0.22) !important",
    },
    ".cm-placeholder": { color: "hsl(var(--muted-foreground))" },
    ".tok-keyword, .tok-operatorKeyword": {
      color: "hsl(var(--primary))",
      fontWeight: "600",
    },
    ".tok-string, .tok-number, .tok-bool": { color: "hsl(var(--success))" },
    ".tok-comment": {
      color: "hsl(var(--muted-foreground))",
      fontStyle: "italic",
    },
    ".tok-operator, .tok-punctuation": { color: "hsl(var(--foreground))" },
  }),
];

// The same editor serves Python and plain text or pseudocode; only the language support differs.
// It reports the cursor line and any selected text so the tutor can be asked about exactly that.
export const AttemptEditor = forwardRef<
  AttemptEditorHandle,
  {
    value: string;
    onChange: (value: string) => void;
    python: boolean;
    onMark: (mark: EditorMark | null) => void;
  }
>(function AttemptEditor({ value, onChange, python: isPython, onMark }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const helpId = useId();
  const latest = useRef({ onChange, onMark });
  latest.current = { onChange, onMark };

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: editor.current?.state.doc.toString() ?? value,
        extensions: [
          editing,
          isPython ? python() : [],
          placeholder(
            isPython
              ? "Write your Python here."
              : "Write your answer, reasoning or pseudocode here.",
          ),
          EditorView.contentAttributes.of({
            id: "attempt",
            "aria-label": "Your attempt",
            "aria-describedby": helpId,
            "data-testid": "input-attempt",
            spellcheck: "false",
            autocapitalize: "off",
            autocorrect: "off",
          }),
          EditorState.changeFilter.of(
            (tr) =>
              !tr.docChanged ||
              tr.newDoc.length <=
                Math.max(draftLimit, tr.startState.doc.length),
          ),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some(
                (tr) => tr.annotation(Transaction.addToHistory) === false,
              )
            )
              latest.current.onChange(update.state.doc.toString());
            if (
              update.selectionSet ||
              update.docChanged ||
              update.focusChanged
            ) {
              const range = update.state.selection.main,
                line = update.state.doc.lineAt(range.from);
              const text = range.empty
                ? line.text.trim()
                : update.state.sliceDoc(range.from, range.to).trim();
              latest.current.onMark(
                text ? { text: text.slice(0, 600), line: line.number } : null,
              );
            }
          }),
        ],
      }),
    });
    editor.current = view;
    return () => view.destroy();
  }, [isPython, helpId]);

  useLayoutEffect(() => {
    const view = editor.current!;
    if (value === view.state.doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: Transaction.addToHistory.of(false),
      filter: false,
    });
  }, [value]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => editor.current?.focus(),
      goToLine: (n) => {
        const view = editor.current;
        if (!view) return;
        const line = view.state.doc.line(
          Math.min(Math.max(n, 1), view.state.doc.lines),
        );
        view.dispatch({
          selection: EditorSelection.cursor(line.from),
          effects: EditorView.scrollIntoView(line.from, { y: "center" }),
        });
        view.focus();
      },
    }),
    [],
  );

  return (
    <>
      <div ref={host} className={frame} />
      <p id={helpId} className="sr-only">
        Tab indents and Shift+Tab outdents. Press Escape, then Tab, to move out
        of the editor.
      </p>
    </>
  );
});
