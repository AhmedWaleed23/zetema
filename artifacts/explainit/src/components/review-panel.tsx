import type { Review } from "@workspace/api-client-react";
import { AlertOctagon, CheckCircle2, Info, Lightbulb, Quote } from "lucide-react";
import { MathContent } from "./math-content";

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-card p-3" data-testid={`score-${label.toLowerCase()}`}>
      <div className="flex items-baseline justify-between"><span className="text-sm font-medium">{label}</span><span className="font-mono text-lg font-semibold">{value}<span className="text-sm text-muted-foreground">/5</span></span></div>
      <div className="mt-2 flex gap-1" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= value ? (value >= 4 ? "bg-[hsl(var(--success))]" : "bg-[hsl(var(--warn))]") : "bg-muted"}`} />)}
      </div>
    </div>
  );
}

export function ReviewPanel({ review, eligible }: { review: Review; eligible: boolean }) {
  const blocking: string[] = [];
  if (review.correctness < 4) blocking.push(`Correctness is ${review.correctness}; at least 4 is required.`);
  if (review.combined < 75) blocking.push(`Combined score is ${review.combined}; at least 75 is required.`);
  if (review.material_errors.length > 0) blocking.push("A material error was found.");
  if (review.reference_issue) blocking.push("The reviewer flagged a possible problem in the reference solution.");
  if (review.uncertainty) blocking.push("The reviewer was uncertain and abstained from approval.");

  return (
    <section aria-labelledby="review-h" className="space-y-5 rounded-3xl border bg-card p-5 md:p-6" data-testid="panel-review">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="review-h" className="font-display text-lg font-bold">Private AI feedback</h3>
        <span className="text-xs text-muted-foreground">Only you can see this · {review.model} · rubric {review.rubricVersion}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Meter label="Correctness" value={review.correctness} />
        <Meter label="Reasoning" value={review.reasoning} />
        <Meter label="Clarity" value={review.clarity} />
      </div>
      <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-secondary/70 p-4">
        <div><div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Combined (server-computed)</div><div className="font-display text-3xl font-extrabold" data-testid="text-combined">{review.combined}<span className="text-base text-muted-foreground">/100</span></div></div>
        <p className="max-w-md text-xs text-muted-foreground">50% correctness, 30% reasoning, 20% clarity. Combined score alone never qualifies: correctness must be at least 4 with no material error or uncertainty.</p>
      </div>

      {eligible ? (
        <p className="flex gap-2 rounded-xl border border-success bg-success-soft p-3 text-sm text-success"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Eligible to publish.</p>
      ) : blocking.length > 0 && (
        <div className="rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn">
          <p className="font-semibold">Why this is not eligible yet</p>
          <ul className="mt-1 list-disc pl-5">{blocking.map((b) => <li key={b}>{b}</li>)}</ul>
          {review.uncertainty_reason && <div className="mt-2"><span className="font-semibold">Reviewer note: </span><MathContent>{review.uncertainty_reason}</MathContent></div>}
        </div>
      )}

      {review.material_errors.length > 0 && (
        <div>
          <h4 className="flex items-center gap-2 font-semibold"><AlertOctagon className="h-4 w-4 text-destructive" aria-hidden />Material errors</h4>
          <ul className="mt-2 space-y-2">
            {review.material_errors.map((e, i) => (
              <li key={i} className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                {e.quote && <blockquote className="border-l-2 border-destructive/50 pl-3"><MathContent>{e.quote}</MathContent></blockquote>}
                <div className="mt-1.5"><span className="font-semibold">Issue: </span><MathContent>{e.issue}</MathContent></div>
                <div className="mt-1"><span className="font-semibold">Try: </span><MathContent>{e.suggestion}</MathContent></div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <List title="Strengths" icon={<CheckCircle2 className="h-4 w-4 text-success" aria-hidden />} items={review.strengths} />
        <List title="Improvements" icon={<Lightbulb className="h-4 w-4 text-warn" aria-hidden />} items={review.improvements} />
      </div>

      {review.evidence.length > 0 && (
        <div>
          <h4 className="flex items-center gap-2 font-semibold"><Quote className="h-4 w-4 text-primary" aria-hidden />Evidence quoted from your text</h4>
          <ul className="mt-2 space-y-2">
            {review.evidence.map((e, i) => (
              <li key={i} className="rounded-xl border p-3 text-sm">
                <span className="mr-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold capitalize text-accent-foreground">{e.criterion}</span>
                <MathContent>{e.quote}</MathContent>
                <MathContent className="mt-1 text-muted-foreground">{e.comment}</MathContent>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="flex gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />AI review can miss errors and is not a correctness guarantee. Thresholds are uncalibrated prototype settings.</p>
    </section>
  );
}

function List({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  return (
    <div>
      <h4 className="flex items-center gap-2 font-semibold">{icon}{title}</h4>
      {items.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">None noted.</p> : (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{items.map((s, i) => <li key={i}><MathContent>{s}</MathContent></li>)}</ul>
      )}
    </div>
  );
}
