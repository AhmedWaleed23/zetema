export type Selection = { start: number; end: number };
export type InsertResult =
  | { ok: true; value: string; caret: number; snippet: string }
  | { ok: false; reason: "empty" | "too_long"; overBy?: number };

/** Wraps LaTeX in the markup MathContent understands. */
export function wrapLatex(latex: string, display: boolean): string {
  const body = latex.trim();
  return display ? `$$${body}$$` : `$${body}$`;
}

/** Clamp a stored selection to the current text so a stale selection never corrupts content. */
export function clampSelection(text: string, sel: Selection | null | undefined): Selection {
  const len = text.length;
  if (!sel) return { start: len, end: len };
  const s = Math.max(0, Math.min(len, Math.floor(sel.start) || 0));
  const e = Math.max(0, Math.min(len, Math.floor(sel.end) || 0));
  return s <= e ? { start: s, end: e } : { start: e, end: s };
}

/** Pure insertion: replaces the selection with the wrapped equation, enforcing max length. */
export function insertEquation(text: string, sel: Selection | null | undefined, latex: string, display: boolean, max: number): InsertResult {
  if (!latex.trim()) return { ok: false, reason: "empty" };
  const { start, end } = clampSelection(text, sel);
  const before = text.slice(0, start);
  const after = text.slice(end);
  let snippet = wrapLatex(latex, display);
  if (display) {
    if (before && !before.endsWith("\n")) snippet = "\n" + snippet;
    if (after && !after.startsWith("\n")) snippet = snippet + "\n";
  }
  const value = before + snippet + after;
  if (value.length > max) return { ok: false, reason: "too_long", overBy: value.length - max };
  return { ok: true, value, caret: start + snippet.length, snippet };
}
