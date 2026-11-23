// Structural reading of short Python-like attempts. Nothing is executed. An attempt either
// matches one of a few exact shapes, line for line, or it is reported as not recognised;
// a rule verdict is never given for code whose structure was only partly understood.
export type Line = { indent: number; text: string };

export function codeLines(source: string): Line[] {
  return source.replace(/\t/g, "    ").split("\n")
    .map(raw => ({ indent: raw.length - raw.trimStart().length, text: raw.replace(/\s+#.*$/, "").trim() }))
    .filter(l => l.text && !l.text.startsWith("#") && !/^(import|from)\s/.test(l.text));
}
export function looksLikeCode(source: string) {
  return codeLines(source).some(l => /^(for|while|if|elif|else|def)\b.*:(\s*\S.*)?$/.test(l.text) || /^def\s+\w+\s*\(/.test(l.text));
}
// Drops a leading "def name(args):" and returns the body with the function's parameter names.
export function functionBody(lines: Line[]): { body: Line[]; params: string[] } {
  const def = /^def\s+\w+\s*\(([^)]*)\)\s*:$/.exec(lines[0]?.text ?? "");
  if (!def) return { body: lines, params: [] };
  return { body: lines.slice(1), params: def[1]!.split(",").map(p => p.trim()).filter(Boolean) };
}
// "if cond: stmt" on one line is the same shape as the two-line form.
export function splitInlineIf(lines: Line[]): Line[] {
  return lines.flatMap(l => {
    const m = /^(if\s.+?):\s*(\S.*)$/.exec(l.text);
    return m && !/^if\s.+\[[^\]]*$/.test(m[1]!) ? [{ indent: l.indent, text: `${m[1]}:` }, { indent: l.indent + 4, text: m[2]! }] : [l];
  });
}
export const NAME = "[A-Za-z_]\\w*";
