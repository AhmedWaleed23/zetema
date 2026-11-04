import { useEffect, useRef, useState } from "react";
import type { MathfieldElement } from "mathlive";
import { AlertTriangle, Loader2, Sigma } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MathContent } from "@/components/math-content";
import { wrapLatex } from "@/lib/equation-insert";

type Tool = { label: string; aria: string; insert: string };
const TOOLS: Tool[] = [
  { label: "a/b", aria: "Fraction", insert: "\\frac{#@}{#?}" },
  { label: "x²", aria: "Power", insert: "#@^{#?}" },
  { label: "x₁", aria: "Subscript", insert: "#@_{#?}" },
  { label: "√x", aria: "Square root", insert: "\\sqrt{#0}" },
  { label: "( )", aria: "Parentheses", insert: "\\left(#0\\right)" },
  { label: "×", aria: "Times", insert: "\\times" },
  { label: "÷", aria: "Divide", insert: "\\div" },
  { label: "=", aria: "Equals", insert: "=" },
  { label: "≠", aria: "Not equal", insert: "\\ne" },
  { label: "<", aria: "Less than", insert: "<" },
  { label: ">", aria: "Greater than", insert: ">" },
  { label: "≤", aria: "Less than or equal", insert: "\\le" },
  { label: "≥", aria: "Greater than or equal", insert: "\\ge" },
  { label: "π", aria: "Pi", insert: "\\pi" },
  { label: "∞", aria: "Infinity", insert: "\\infty" },
  { label: "d/dx", aria: "Derivative", insert: "\\frac{d}{dx}\\left(#0\\right)" },
  { label: "∫", aria: "Integral", insert: "\\int_{#?}^{#?}#0\\,dx" },
];

let configured = false;
async function loadMathLive() {
  const mod = await import("mathlive");
  if (!configured) {
    const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");
    mod.MathfieldElement.fontsDirectory = `${base}mathlive/fonts`;
    mod.MathfieldElement.soundsDirectory = null;
    configured = true;
  }
  return mod.MathfieldElement;
}

export function EquationDialog({ open, onOpenChange, onInsert, error }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onInsert: (latex: string, display: boolean) => void;
  error?: string | null;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<MathfieldElement | null>(null);
  const [latex, setLatex] = useState("");
  const [display, setDisplay] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!open) return;
    setLatex(""); setDisplay(false); setStatus("loading"); setKeyboardHeight(0);
    let cancelled = false;
    let mf: MathfieldElement | null = null;
    let keyboard: (typeof window)["mathVirtualKeyboard"] | null = null;
    const onGeometry = () => setKeyboardHeight(Math.max(0, keyboard?.boundingRect.height ?? 0));
    const onInput = () => mf && setLatex(mf.getValue("latex"));
    loadMathLive().then((MF) => {
      const host = hostRef.current;
      if (cancelled || !host) return;
      mf = new MF();
      mf.setAttribute("aria-label", "Equation editor");
      mf.setAttribute("data-testid", "input-equation-visual");
      mf.mathVirtualKeyboardPolicy = "auto";
      mf.smartFence = true;
      mf.className = "equation-field";
      mf.addEventListener("input", onInput);
      keyboard = window.mathVirtualKeyboard;
      keyboard.addEventListener("geometrychange", onGeometry);
      onGeometry();
      host.replaceChildren(mf);
      fieldRef.current = mf;
      setStatus("ready");
      requestAnimationFrame(() => mf?.focus());
    }).catch(() => { if (!cancelled) setStatus("failed"); });
    return () => {
      cancelled = true;
      keyboard?.removeEventListener("geometrychange", onGeometry);
      keyboard?.hide();
      mf?.removeEventListener("input", onInput);
      mf?.remove();
      fieldRef.current = null;
    };
  }, [open]);

  const tool = (t: Tool) => {
    const mf = fieldRef.current;
    if (!mf) return;
    mf.executeCommand(["insert", t.insert, { selectionMode: "placeholder", focus: true }]);
    setLatex(mf.getValue("latex"));
    mf.focus();
  };

  const setSource = (v: string) => {
    setLatex(v);
    const mf = fieldRef.current;
    if (mf && mf.getValue("latex") !== v) mf.setValue(v, { silenceNotifications: true });
  };

  const markup = latex.trim() ? wrapLatex(latex, display) : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl rounded-3xl border bg-card" data-testid="dialog-equation"
        style={{ top:`calc((100dvh - ${keyboardHeight}px) / 2)`,
          maxHeight:`calc(100dvh - ${keyboardHeight}px - 1.5rem)`, overflowY:"auto" }}
        onCloseAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2 text-xl"><Sigma className="h-5 w-5 text-primary" aria-hidden />Insert equation</DialogTitle>
          <DialogDescription>Build it visually, type it, or use the buttons. It is added to your explanation as plain text markup.</DialogDescription>
        </DialogHeader>

        <div role="toolbar" aria-label="Equation structures" className="flex flex-wrap gap-1.5">
          {TOOLS.map((t) => (
            <button key={t.aria} type="button" aria-label={t.aria} title={t.aria} disabled={status !== "ready"}
              onMouseDown={(e) => e.preventDefault()} onClick={() => tool(t)} data-testid={`button-eq-${t.aria.toLowerCase().replace(/\s+/g, "-")}`}
              className="min-w-10 rounded-lg border bg-background px-2.5 py-1.5 font-serif text-sm transition-colors hover:border-primary/50 hover:bg-accent hover:text-accent-foreground disabled:opacity-40">
              {t.label}
            </button>
          ))}
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Visual equation</span>
          <div className="equation-host rounded-2xl border bg-background p-2 transition-colors focus-within:border-primary">
            <div ref={hostRef} />
            {status === "loading" && <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Loading editor...</div>}
            {status === "failed" && <p className="p-3 text-sm text-warn">The visual editor could not load. You can still type LaTeX below.</p>}
          </div>
        </div>

        <div>
          <label htmlFor="equation-source" className="mb-1.5 block text-xs font-semibold text-muted-foreground">Source markup (LaTeX, editable)</label>
          <input id="equation-source" value={latex} onChange={(e) => setSource(e.target.value)} spellCheck={false} autoComplete="off"
            data-testid="input-equation-source" placeholder="\frac{a}{b}"
            className="w-full rounded-xl border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-primary" />
        </div>

        <fieldset className="flex flex-wrap gap-2 text-sm">
          <legend className="sr-only">Placement</legend>
          {[{ v: false, l: "Inline, within a sentence" }, { v: true, l: "Display, on its own line" }].map((o) => (
            <label key={String(o.v)} className={`cursor-pointer rounded-full border px-3 py-1.5 transition-colors hover:border-primary/50 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[hsl(var(--ring))] ${display === o.v ? "border-primary bg-accent text-accent-foreground font-semibold" : "bg-background"}`}>
              <input type="radio" name="eq-display" className="sr-only" checked={display === o.v} onChange={() => setDisplay(o.v)} data-testid={`radio-eq-${o.v ? "display" : "inline"}`} />{o.l}
            </label>
          ))}
        </fieldset>

        {markup && (
          <div className="rounded-xl border bg-background p-3 text-sm">
            <p className="text-xs font-semibold text-muted-foreground">Will insert <code className="ml-1 break-all font-mono text-foreground" data-testid="text-equation-markup">{markup}</code></p>
            <MathContent className="mt-2">{markup}</MathContent>
          </div>
        )}

        {error && <p role="alert" className="flex gap-2 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn" data-testid="text-equation-error"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}</p>}

        <DialogFooter className="gap-2">
          <button type="button" onClick={() => onOpenChange(false)} data-testid="button-equation-cancel"
            className="rounded-full border bg-background px-4 py-2 text-sm font-semibold hover:bg-secondary">Cancel</button>
          <button type="button" disabled={!latex.trim()} onClick={() => onInsert(latex, display)} data-testid="button-equation-insert"
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">Insert equation</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
