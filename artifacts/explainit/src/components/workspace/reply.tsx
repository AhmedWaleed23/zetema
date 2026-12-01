import { AlertTriangle, Check, CircleSlash } from "lucide-react";
import type { TutorCase, TutorRun, TutorTurn, TutorTurnInputAction } from "@workspace/api-client-react";

export const ACTION_LABEL: Record<TutorTurnInputAction, string> = {
  ask: "A question", explain: "Explain this", hint: "Give me a hint", check: "Check my attempt", run: "Run", step: "Show one step", all_steps: "Show all remaining steps", why: "Why does this step work?",
};
const Row = ({ label, children, mono = true }: { label: string; children: React.ReactNode; mono?: boolean }) => (
  <div className="ws-row"><dt>{label}</dt><dd className={mono ? "font-mono whitespace-pre-wrap" : ""}>{children}</dd></div>
);

function InlineCodeText({ text }: { text: string }) {
  const parts = text.split(/(`[^`\n]+`)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
          <code key={i} className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[0.88em]">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function CaseView({ c }: { c: TutorCase }) {
  return (
    <dl className="ws-case" data-testid={`case-${c.outcome}`}>
      <Row label="Input">{c.input}</Row>
      {c.outcome === "hidden" ? <Row label="Observed" mono={false}><span className="text-muted-foreground">your prediction?</span></Row> : (
        <>
          <Row label="Expected">{c.expected}</Row>
          <Row label="Observed">{c.returned ?? (c.error ? "nothing (error)" : c.outcome === "stopped" ? "nothing (stopped)" : "None")}
            <span className={`ml-2 font-sans text-xs ${c.outcome === "match" ? "text-success" : "text-warn"}`}>{c.outcome === "match" ? "matches" : c.outcome === "mismatch" ? "does not match" : c.outcome === "stopped" ? "stopped after too many steps" : "error"}</span></Row>
          {c.printed && <Row label="Printed">{c.printed}</Row>}
          {c.error && <Row label="Error">{c.error}</Row>}
        </>
      )}
    </dl>
  );
}

function RunView({ run }: { run: TutorRun }) {
  return (
    <div data-testid={`run-${run.status}`}>
      <dl className="ws-case">
        {run.input && <Row label="Input">{run.input}</Row>}
        {run.status === "ok" && run.input && <Row label="Returned">{run.returned}</Row>}
        {(run.printed || run.status === "ok") && <Row label="Printed">{run.printed ? <span className="whitespace-pre-wrap">{run.printed}{run.printedCut ? "\n… (output cut)" : ""}</span> : <span className="font-sans text-muted-foreground">nothing</span>}</Row>}
        {run.error && <Row label={run.status === "ok" ? "Note" : "Stopped"}><span className="whitespace-pre-wrap">{run.error}</span></Row>}
      </dl>
      {run.trace.length > 0 && (
        <details className="mt-2 text-sm" data-testid="details-trace">
          <summary className="cursor-pointer font-medium text-primary">Show the trace of this run</summary>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="ws-trace"><thead><tr><th scope="col">Line</th><th scope="col">What it holds</th></tr></thead>
              <tbody>{run.trace.map((r, i) => (
                <tr key={i}><td style={{ paddingLeft: `${0.5 + r.depth * 0.75}rem` }}>{r.line}</td>
                  <td>{r.returns !== undefined ? <span>returns {r.returns}</span> : Object.entries(r.vars ?? {}).map(([k, v]) => `${k} = ${v}`).join("   ")}</td></tr>
              ))}</tbody></table>
            {run.traceCut && <p className="mt-1 text-xs text-muted-foreground">The trace is cut after the first steps.</p>}
          </div>
        </details>
      )}
    </div>
  );
}

// One short line saying where a reply came from, so a run result, prepared wording and model wording
// are never mistaken for each other.
function basisLabel(turn: TutorTurn) {
  const reply = turn.reply!;
  if (reply.basis === "executed") return "From running your code.";
  if (reply.basis === "evidence") return "From running your code only.";
  if (reply.basis === "model") return reply.kind === "assess" ? null : "Written by the tutor model; it can be wrong.";
  if (reply.basis !== "prepared" || reply.notice) return null;
  if (reply.kind === "steps") return "From the worked solution prepared for this problem.";
  if (reply.kind === "predict") return "Prepared practice prompt. The inputs were chosen from real runs of your code; their results are held back until you predict.";
  if (reply.kind === "answer" && reply.cases.length) return "Prepared reply, chosen by comparing your prediction with the real run shown here.";
  return "Prepared from this problem's own material, not written for your exact wording.";
}

export function ReplyBody({ turn, onWhy }: { turn: TutorTurn; onWhy: (index: number) => void }) {
  const reply = turn.reply!;
  const a = reply.assessment;
  const basis = basisLabel(turn);
  return (
    <div className="space-y-2 text-[0.95rem] leading-relaxed">
      {reply.kind !== "run" && reply.kind !== "steps" && reply.text && <p className="whitespace-pre-wrap" data-testid="reply-text"><InlineCodeText text={reply.text} /></p>}
      {(reply.kind === "run" || (reply.kind === "steps" && reply.text.length > 30)) && <p className="text-sm text-muted-foreground" data-testid="reply-lead"><InlineCodeText text={reply.text} /></p>}
      {a && a.total > 0 && reply.cases.length > 0 ? (
        <details className="ws-evidence" open={reply.basis === "evidence"}><summary>Checked {a.total} inputs · {a.passed} matched</summary>{reply.cases.map((c) => <CaseView key={c.id} c={c} />)}</details>
      ) : reply.cases.map((c) => <CaseView key={c.id} c={c} />)}
      {reply.run && <RunView run={reply.run} />}
      {reply.steps.map((s) => (
        <div key={s.index} data-testid={`shown-step-${s.index}`}>
          <p><span className="font-semibold">Step {s.index}.</span> {s.action}</p>
          {s.code && <pre className="math-code mt-1.5 rounded-lg bg-secondary px-3 py-2">{s.code}</pre>}
          {s.why ? <p className="mt-1.5 border-l-2 border-primary/40 pl-3 text-sm" data-testid={`step-why-${s.index}`}><span className="font-semibold">Why: </span>{s.why}</p>
            : s.hasWhy && reply.kind === "steps" && <button type="button" className="ws-link mt-1 text-sm" onClick={() => onWhy(s.index)} data-testid={`button-why-${s.index}`}>Why?</button>}
        </div>
      ))}
      {a && (
        <ul className="ws-assess" data-testid="reply-assessment">
          <li>{a.basis === "executed" && a.total > 0
            ? <>{a.output === "passed" ? <Check className="ws-ico text-success" aria-hidden /> : <CircleSlash className="ws-ico text-warn" aria-hidden />}Ran your code: {a.passed} of {a.total} checked inputs matched</>
            : <><CircleSlash className="ws-ico text-muted-foreground" aria-hidden />Not run: {a.basis === "reasoned" ? "the tutor read your answer" : "nothing could be run"}</>}</li>
          {a.constraints !== "not_assessed" && <li>{a.constraints === "met" ? <Check className="ws-ico text-success" aria-hidden /> : <CircleSlash className="ws-ico text-warn" aria-hidden />}
            Stated limits: {a.constraints === "met" ? "met" : "not met"} ({a.constraintsBasis === "measured" ? "measured on growing inputs" : "the tutor's reasoning"})</li>}
          {a.verdict === "solved" && <li className="font-semibold text-success"><Check className="ws-ico" aria-hidden />Accepted as a solution</li>}
        </ul>
      )}
      {reply.notice && <p className="flex gap-1.5 text-xs text-warn" data-testid="reply-notice"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{reply.notice}</p>}
      {basis && <p className="text-[11.5px] text-muted-foreground/80" data-testid="reply-basis">{basis}</p>}
      {reply.basis === "model" && reply.kind === "assess" && <p className="text-[11.5px] text-muted-foreground/80">The wording is the tutor model's and can be wrong; the run results above are from your code. Say so if you disagree.</p>}
    </div>
  );
}
