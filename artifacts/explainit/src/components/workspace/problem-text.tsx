import { useState } from "react";
import { MathContent } from "@/components/math-content";

const CODE_LINE = /^(\s{2,}\S|\t|def \w|class \w|for .*:\s*$|while .*:\s*$|if .*:\s*$|else:\s*$|return\b|import \w|from \w+ import)/;

// The assignment as the student confirmed it: prose wraps for reading, code keeps its indentation.
// A long assignment starts folded so the editor stays in view, and opens beside the draft.
export function ProblemText({ text, maths }: { text: string; maths: boolean }) {
  const [open, setOpen] = useState(false);
  const blocks: { code: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const code = CODE_LINE.test(line), last = blocks[blocks.length - 1];
    if (!line.trim()) { if (last?.code) last.lines.push(line); else blocks.push({ code: false, lines: [] }); continue; }
    if (last && last.code === code && (code || last.lines.length)) last.lines.push(line);
    else blocks.push({ code, lines: [line] });
  }
  const long = text.length > 700 || text.split("\n").length > 12;
  return (
    <div>
      <div id="problem-full" className={`ws-problem ${long && !open ? "ws-problem-folded" : ""}`}>
        {blocks.filter((b) => b.lines.length).map((b, i) => b.code
          ? <pre key={i} className="math-code my-2 rounded-lg bg-secondary px-3 py-2">{b.lines.join("\n").replace(/\s+$/, "")}</pre>
          : maths ? <MathContent key={i} className="my-1.5">{b.lines.join("\n")}</MathContent> : <p key={i} className="my-1.5 whitespace-pre-wrap">{b.lines.join("\n")}</p>)}
      </div>
      {long && <button type="button" className="mt-1 text-sm font-medium text-primary underline" aria-expanded={open} aria-controls="problem-full" onClick={() => setOpen(!open)} data-testid="button-problem-toggle">{open ? "Show less of the problem" : "Show the full problem"}</button>}
    </div>
  );
}
