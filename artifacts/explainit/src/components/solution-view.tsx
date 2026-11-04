import type { Problem } from "@workspace/api-client-react";
import { AlertTriangle, BadgeCheck, Sparkles } from "lucide-react";
import { MathContent } from "./math-content";

export function CheckedBadge({ checked }: { checked: boolean }) {
  return checked ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success"><BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Manually checked</span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-warn bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn"><Sparkles className="h-3.5 w-3.5" aria-hidden /> AI-generated draft</span>
  );
}

export function SolutionView({ problem }: { problem: Problem }) {
  const code = problem.subject === "programming";
  return (
    <section aria-labelledby="solution-h" className="rounded-3xl border bg-card p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="solution-h" className="font-display text-xl font-bold">Worked solution</h2>
        <span className="text-xs text-muted-foreground">Solution version {problem.solutionVersion}</span>
      </div>
      {problem.flagged && (
        <p role="alert" className="mt-3 flex gap-2 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> This solution has been flagged as possibly wrong. Explanations stay private until it is resolved.
        </p>
      )}
      {problem.assumptions.length > 0 && (
        <div className="mt-4 text-sm"><span className="font-semibold">Assumptions: </span><MathContent>{problem.assumptions.join("; ")}</MathContent></div>
      )}
      <ol className="mt-5 space-y-3">
        {problem.steps.map((s) => (
          <li key={s.index} data-testid={`step-${s.index}`} className="grid grid-cols-[2rem_1fr] gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent font-mono text-sm font-semibold text-accent-foreground">{s.index}</span>
            <div className="min-w-0 rounded-xl bg-secondary/60 px-4 py-2.5">
              <MathContent code={code} className="text-[0.95rem]">{s.expression_or_code}</MathContent>
              {s.action && <MathContent className="mt-1 text-sm text-muted-foreground">{s.action}</MathContent>}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-baseline gap-3 rounded-2xl border border-success bg-success-soft px-4 py-3">
        <span className="text-xs font-bold uppercase tracking-wider text-success">Final answer</span>
        <div data-testid="text-final-answer" className="min-w-0 max-w-full text-base font-semibold"><MathContent>{problem.finalAnswer}</MathContent></div>
      </div>
    </section>
  );
}
