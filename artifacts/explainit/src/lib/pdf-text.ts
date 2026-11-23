// Rebuilds readable lines from positioned text runs of one PDF page. Leading indentation is
// kept because it carries meaning in code; characters are never substituted or normalised.
export type TextRun = { str: string; x: number; y: number; width: number; height: number };

const median = (values: number[]) => { const s = [...values].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };

export function pageTextFromRuns(runs: TextRun[]): string {
  const visible = runs.filter(r => r.str.trim().length > 0);
  if (!visible.length) return "";
  const charWidth = median(visible.map(r => r.width / r.str.length).filter(w => w > 0)) || 6;
  const lineHeight = median(visible.map(r => r.height).filter(h => h > 0)) || 12;
  // PDF coordinates grow upwards, so higher y comes first.
  const sorted = [...visible].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; runs: TextRun[] }[] = [];
  for (const run of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line.y - run.y) <= lineHeight * 0.45) line.runs.push(run);
    else lines.push({ y: run.y, runs: [run] });
  }
  const left = Math.min(...lines.map(l => Math.min(...l.runs.map(r => r.x))));
  const out: string[] = [];
  lines.forEach((line, index) => {
    const parts = line.runs.sort((a, b) => a.x - b.x);
    let text = " ".repeat(Math.max(0, Math.round((parts[0]!.x - left) / charWidth)));
    parts.forEach((run, i) => {
      if (i > 0) {
        const prev = parts[i - 1]!;
        const gap = run.x - (prev.x + prev.width);
        if (gap > charWidth * 0.4 && !/\s$/.test(text) && !/^\s/.test(run.str)) text += " ".repeat(Math.max(1, Math.round(gap / charWidth)));
      }
      text += run.str;
    });
    if (index > 0 && lines[index - 1]!.y - line.y > lineHeight * 1.9) out.push("");
    out.push(text.trimEnd());
  });
  return out.join("\n");
}

// Splits a page into numbered exercises so the learner can pick exactly one.
export function splitExercises(text: string): string[] {
  const blocks: string[][] = [];
  for (const line of text.split("\n")) {
    if (/^(\d{1,2}[.)]|(exercise|problem|question|task|q)\s*\d{1,2}\b[.:)]?)(\s|$)/i.test(line) || !blocks.length) blocks.push([line]);
    else blocks[blocks.length - 1]!.push(line);
  }
  const result = blocks.map(b => b.join("\n").trim()).filter(Boolean);
  return result.length >= 2 && result.filter(b => /^(\d{1,2}[.)]|(exercise|problem|question|task|q)\s*\d)/i.test(b)).length >= 2 ? result : [];
}
