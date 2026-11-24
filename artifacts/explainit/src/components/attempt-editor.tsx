import { useId, useLayoutEffect, useRef, useState } from "react";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { indentUnit, syntaxHighlighting } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";

const draftLimit = 12000;
const prompt = "Write your attempt here...";
const frame = "w-full rounded-2xl border bg-background text-[0.9rem] leading-relaxed focus-within:border-primary";

const pythonEditing = [
  python(),
  indentUnit.of("    "),
  EditorState.tabSize.of(4),
  syntaxHighlighting(classHighlighter),
  history(),
  keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
  EditorView.lineWrapping,
  placeholder(prompt),
  EditorView.theme({
    "&": { minHeight: "21rem", maxHeight: "32rem", fontSize: "inherit" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { overflow: "auto", fontFamily: "inherit", lineHeight: "inherit" },
    ".cm-content": { padding: "1rem 0" },
    ".cm-line": { padding: "0 1rem" },
    ".cm-placeholder": { color: "hsl(var(--muted-foreground))" },
    ".tok-keyword, .tok-operatorKeyword": { color: "hsl(var(--foreground))", fontWeight: "bold" },
    ".tok-string, .tok-number, .tok-bool": { color: "hsl(var(--success))" },
    ".dark & .tok-string, .dark & .tok-number, .dark & .tok-bool": { color: "hsl(152 55% 65%)" },
    ".tok-comment": { color: "hsl(var(--muted-foreground))", fontStyle: "italic" },
  }),
];

function PythonAttempt({ value, onChange, helpId }: {
  value: string;
  onChange: (value: string) => void;
  helpId: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView>(null);

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      extensions: [
        pythonEditing,
        EditorView.contentAttributes.of({
          id: "attempt",
          "aria-label": "Your attempt",
          "aria-describedby": helpId,
          "data-testid": "input-attempt",
          spellcheck: "false",
          autocapitalize: "off",
          autocorrect: "off",
        }),
        EditorState.changeFilter.of((tr) => !tr.docChanged || tr.newDoc.length <= Math.max(draftLimit, tr.startState.doc.length)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(Transaction.addToHistory) === false)) {
            onChange(update.state.doc.toString());
          }
        }),
      ],
    });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [helpId, onChange]);

  useLayoutEffect(() => {
    const view = editor.current!;
    const doc = view.state.doc;
    if (value === doc.toString()) return;
    view.dispatch({
      changes: { from: 0, to: doc.length, insert: value },
      annotations: Transaction.addToHistory.of(false),
      filter: false,
    });
  }, [value]);

  return <div ref={host} className={`${frame} overflow-hidden font-mono`} />;
}

export function AttemptEditor({ value, onChange, programming }: {
  value: string;
  onChange: (value: string) => void;
  programming: boolean;
}) {
  const [pythonMode, setPythonMode] = useState(programming);
  const helpId = useId();

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={pythonMode} onChange={(event) => setPythonMode(event.target.checked)} />
          Python editing
        </label>
        {pythonMode && <p id={helpId} className="text-xs text-muted-foreground">Tab indents. Shift+Tab outdents. Press Esc, then Tab to leave.</p>}
      </div>
      {pythonMode ? <PythonAttempt value={value} onChange={onChange} helpId={helpId} /> : (
        <>
          <label htmlFor="attempt" className="sr-only">Your attempt</label>
          <textarea id="attempt" data-testid="input-attempt" value={value} maxLength={draftLimit} rows={12}
            onChange={(event) => onChange(event.target.value)} placeholder={prompt}
            className={`${frame} resize-y p-4 outline-none`} />
        </>
      )}
    </>
  );
}
