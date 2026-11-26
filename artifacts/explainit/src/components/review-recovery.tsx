import { useState } from "react";
import { AlertTriangle, ClipboardCheck, Loader2, RotateCcw } from "lucide-react";
import { failureCopy, type FailureView } from "@/lib/explain";

const SELF_CHECK = [
  "Does your explanation say why this method applies to this problem, not only what the steps are?",
  "For each step of the worked solution, can you point to the sentence where you explain why it is allowed?",
  "Did you state the assumptions or conditions the solution depends on?",
  "Pick one specific value or input. Does your explanation predict what happens to it?",
];

export function ReviewRecovery({ failure, canRetry, retrying, onRetry }: { failure: FailureView; canRetry: boolean; retrying: boolean; onRetry: () => void }) {
  const [checked, setChecked] = useState<boolean[]>(() => SELF_CHECK.map(() => false));
  const copy = failureCopy(failure);
  return (
    <section aria-labelledby="recovery-h" className="mt-3 space-y-3 rounded-2xl border border-warn bg-warn-soft p-4 text-sm" data-testid="panel-review-recovery">
      <div role="alert" className="flex gap-2 text-warn">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          <h3 id="recovery-h" className="font-semibold">{copy.title}</h3>
          <p className="mt-1" data-testid="text-failure">{copy.body} Your draft is saved.</p>
        </div>
      </div>
      <button type="button" onClick={onRetry} disabled={!canRetry} data-testid="button-review-retry"
        className="inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2 font-semibold hover:bg-secondary disabled:opacity-50">
        {retrying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />}Try the review again
      </button>
      <div className="rounded-xl border bg-background p-3 text-foreground" data-testid="panel-self-check">
        <h4 className="flex items-center gap-2 font-semibold"><ClipboardCheck className="h-4 w-4 text-primary" aria-hidden />Self-check you can do now</h4>
        <p className="mt-1 text-xs text-muted-foreground">Not AI feedback. No score. It does not affect review or publishing, and your ticks are not saved.</p>
        <ul className="mt-2 space-y-2">
          {SELF_CHECK.map((question, i) => (
            <li key={question}>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]" checked={checked[i]} onChange={(e) => setChecked(checked.map((c, k) => k === i ? e.target.checked : c))} />
                <span>{question}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
