/**
 * Display-only editorial formatter for problem statements (`ProblemText`).
 * Parses structured EXAMPLE callouts, lists, fenced blocks, and inline Python tokens
 * into readable typography without altering stored problem text or model inputs.
 */
import { Fragment, useState } from "react";
import { MathContent } from "@/components/math-content";

const CODE_LINE =
  /^(\s{2,}\S|\t|def \w|class \w|for .*:\s*$|while .*:\s*$|if .*:\s*$|else:\s*$|return\b|import \w|from \w+ import)/;
const BULLET_LINE = /^\s*(?:[-*•])\s+(.*)$/;
const NUMBERED_LINE = /^\s*(\d+)\.\s+(.*)$/;
const EXAMPLE_HEAD = /^(Examples?|Sample Inputs?|Sample Outputs?):\s*(.*)$/i;
const INLINE_EXAMPLE = /\s+(Examples?|Sample Inputs?|Sample Outputs?):\s+(.+)$/i;

const INLINE_TOKEN_RE =
  /(`[^`\n]+`|O\([^)\n]{1,32}\)|[A-Za-z_]\w*\([^()\n]{0,80}\)|\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b|\[[^\[\]\n]{0,80}\]|\{[^{}\n]{0,80}\}|\b(?:None|True|False)\b)/g;

const CODE_CHIP =
  "rounded-md border border-[#E4DDD0] bg-[#F4EFE5] px-1.5 py-0.5 font-mono text-[0.84em] font-medium text-[#171B2C]";

function FormattedInline({ text }: { text: string }) {
  const parts: Array<{ code: boolean; value: string }> = [];
  let last = 0;
  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) {
      parts.push({ code: false, value: text.slice(last, idx) });
    }
    const raw = match[0];
    const value =
      raw.startsWith("`") && raw.endsWith("`") && raw.length > 2
        ? raw.slice(1, -1)
        : raw;
    parts.push({ code: true, value });
    last = idx + raw.length;
  }
  if (last < text.length) {
    parts.push({ code: false, value: text.slice(last) });
  }
  return (
    <>
      {parts.map((part, i) =>
        part.code ? (
          <code key={i} className={CODE_CHIP}>
            {part.value}
          </code>
        ) : (
          <Fragment key={i}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}

function ExampleCallout({ label, body }: { label: string; body: string }) {
  return (
    <div className="my-2.5 rounded-xl border border-[#E4DDD0] bg-[#F8F5EE]/85 px-3.5 py-2.5">
      <div className="mb-1 font-mono text-[0.68rem] font-bold uppercase tracking-[0.06em] text-[#6B6559]">
        {label}
      </div>
      <p className="whitespace-pre-wrap text-[0.93rem] leading-[1.65] text-[#171B2C]">
        <FormattedInline text={body} />
      </p>
    </div>
  );
}

function ProseBlock({ text }: { text: string }) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (BULLET_LINE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && BULLET_LINE.test(lines[i]!)) {
        items.push(lines[i]!.match(BULLET_LINE)![1]!);
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-2 list-disc space-y-1 pl-5">
          {items.map((item, k) => (
            <li key={k}>
              <FormattedInline text={item} />
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (NUMBERED_LINE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && NUMBERED_LINE.test(lines[i]!)) {
        items.push(lines[i]!.match(NUMBERED_LINE)![2]!);
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="my-2 list-decimal space-y-1 pl-5">
          {items.map((item, k) => (
            <li key={k}>
              <FormattedInline text={item} />
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      !BULLET_LINE.test(lines[i]!) &&
      !NUMBERED_LINE.test(lines[i]!)
    ) {
      paraLines.push(lines[i]!);
      i++;
    }
    const paragraph = paraLines.join("\n").trim();
    if (!paragraph) continue;

    const headMatch = paragraph.match(EXAMPLE_HEAD);
    if (headMatch && headMatch[2]?.trim()) {
      elements.push(
        <ExampleCallout
          key={`ex-${i}`}
          label={headMatch[1]!.toUpperCase()}
          body={headMatch[2]!.trim()}
        />,
      );
      continue;
    }

    const inlineMatch = paragraph.match(INLINE_EXAMPLE);
    if (inlineMatch && inlineMatch.index !== undefined) {
      const lead = paragraph.slice(0, inlineMatch.index).trim();
      const label = inlineMatch[1]!.toUpperCase();
      const body = inlineMatch[2]!.trim();
      if (lead) {
        elements.push(
          <p key={`p-${i}`} className="my-1.5 whitespace-pre-wrap">
            <FormattedInline text={lead} />
          </p>,
        );
      }
      elements.push(<ExampleCallout key={`ex-${i}`} label={label} body={body} />);
      continue;
    }

    elements.push(
      <p key={`p-${i}`} className="my-1.5 whitespace-pre-wrap">
        <FormattedInline text={paragraph} />
      </p>,
    );
  }

  return <>{elements}</>;
}

// The assignment as the student confirmed it: prose wraps for reading, code keeps its indentation.
// A long assignment starts folded so the editor stays in view, and opens beside the draft.
export function ProblemText({ text, maths }: { text: string; maths: boolean }) {
  const [open, setOpen] = useState(false);
  const blocks: { code: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const code = CODE_LINE.test(line),
      last = blocks[blocks.length - 1];
    if (!line.trim()) {
      if (last?.code) last.lines.push(line);
      else blocks.push({ code: false, lines: [] });
      continue;
    }
    if (last && last.code === code && (code || last.lines.length))
      last.lines.push(line);
    else blocks.push({ code, lines: [line] });
  }
  const long = text.length > 700 || text.split("\n").length > 12;
  return (
    <div>
      <div
        id="problem-full"
        className={`ws-problem ${long && !open ? "ws-problem-folded" : ""}`}
      >
        {blocks
          .filter((b) => b.lines.length)
          .map((b, i) =>
            b.code ? (
              <pre
                key={i}
                className="math-code my-2 rounded-xl border border-[#E4DDD0] bg-[#F6F2E9] px-3.5 py-2.5 text-[0.86rem] leading-[1.6]"
              >
                {b.lines.join("\n").replace(/\s+$/, "")}
              </pre>
            ) : maths ? (
              <MathContent key={i} className="my-1.5">
                {b.lines.join("\n")}
              </MathContent>
            ) : (
              <ProseBlock key={i} text={b.lines.join("\n")} />
            ),
          )}
      </div>
      {long && (
        <button
          type="button"
          className="mt-1 text-sm font-medium text-primary underline"
          aria-expanded={open}
          aria-controls="problem-full"
          onClick={() => setOpen(!open)}
          data-testid="button-problem-toggle"
        >
          {open ? "Show less of the problem" : "Show the full problem"}
        </button>
      )}
    </div>
  );
}
