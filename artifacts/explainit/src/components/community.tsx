import { MathContent } from "./math-content";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  reportError, setHelpful, getGetProblemQueryKey, getGetRewardsQueryKey, getGetLeaderboardQueryKey, getGetContributionsQueryKey,
  type Explanation, type ProblemDetail,
} from "@workspace/api-client-react";
import { Eye, Flag, Heart, Loader2, ShieldCheck, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { errMessage, formatDate, invalidateAll } from "@/lib/explain";

export function ReportDialog({ open, onOpenChange, problemId, explanation, title, description }: {
  open: boolean; onOpenChange: (o: boolean) => void; problemId: string; explanation?: Explanation; title: string; description: string;
}) {
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const qc = useQueryClient();
  const send = useMutation({
    mutationFn: () => reportError({ problemId, ...(explanation ? { explanationId: explanation.id, revision: explanation.revision } : {}), reason: reason.trim() }),
    onSuccess: (r) => {
      setDone(r.message || "Report received."); setReason("");
      invalidateAll(qc, [getGetProblemQueryKey(problemId), getGetContributionsQueryKey()]);
    },
  });
  const len = reason.trim().length;
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setDone(null); send.reset(); } }}>
      <DialogContent className="rounded-3xl bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {done ? (
          <div role="status" className="rounded-2xl border border-success bg-success-soft p-4 text-sm text-success" data-testid="text-report-done">
            <p className="font-semibold">Thank you. Your report is private.</p>
            <p className="mt-1">{done}</p>
            <p className="mt-1">{explanation ? "This revision is held from recommendations while it is checked." : "Publishing on this problem is paused while the solution is checked."}</p>
            <button type="button" onClick={() => onOpenChange(false)} className="mt-3 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground" data-testid="button-report-close">Close</button>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (len >= 10) send.mutate(); }} className="space-y-3">
            <label htmlFor="report-reason" className="text-sm font-semibold">What looks wrong?</label>
            <textarea id="report-reason" data-testid="input-report-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} rows={5}
              placeholder="Point to the step or sentence and say why it seems incorrect." className="w-full rounded-2xl border bg-background p-3 text-sm outline-none focus:border-primary" />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{len < 10 ? `At least 10 characters (${len}/10)` : "Reports are stored privately. The author is not told who reported."}</span>
              <span>{reason.length}/2000</span>
            </div>
            {send.isError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{errMessage(send.error, "Report could not be sent. Your text is still here.")}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => onOpenChange(false)} className="rounded-full border px-4 py-2 text-sm font-semibold">Cancel</button>
              <button type="submit" disabled={len < 10 || send.isPending} data-testid="button-report-submit" className="inline-flex items-center gap-2 rounded-full bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground disabled:opacity-50">
                {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Flag className="h-4 w-4" aria-hidden />}Send private report
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

type Sort = "recommended" | "newest";

export function CommunityExplanations({ problemId, explanations, myDraftId }: { problemId: string; explanations: Explanation[]; myDraftId?: string }) {
  const [sort, setSort] = useState<Sort>("recommended");
  const [reporting, setReporting] = useState<Explanation | null>(null);
  const published = useMemo(() => explanations.filter((e) => e.state === "published" && e.id !== myDraftId), [explanations, myDraftId]);
  const list = useMemo(() => {
    const byDate = (a: Explanation, b: Explanation) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    if (sort === "newest") return [...published].sort(byDate);
    return published.filter((e) => !e.underReview).sort((a, b) => (b.helpfulCount ?? 0) - (a.helpfulCount ?? 0) || (b.review?.combined ?? 0) - (a.review?.combined ?? 0) || byDate(a, b));
  }, [published, sort]);
  const hidden = published.filter((e) => e.underReview).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Sort explanations" className="inline-flex rounded-full border bg-card p-1">
          {(["recommended", "newest"] as Sort[]).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={sort === s} onClick={() => setSort(s)} data-testid={`button-sort-${s}`}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize transition-colors ${sort === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{s}</button>
          ))}
        </div>
        {sort === "recommended" && hidden > 0 && <p className="text-xs text-muted-foreground">{hidden} under review {hidden === 1 ? "is" : "are"} only listed in Newest.</p>}
      </div>
      {list.length === 0 ? (
        <div className="paper-dots rounded-3xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {published.length === 0 ? "No learner has published an explanation here yet. Yours could be the first." : "Nothing to recommend right now. Switch to Newest to see everything published."}
        </div>
      ) : list.map((e) => <ExplanationCard key={e.id} e={e} problemId={problemId} onReport={() => setReporting(e)} />)}
      <ReportDialog open={!!reporting} onOpenChange={(o) => !o && setReporting(null)} problemId={problemId} explanation={reporting ?? undefined}
        title="Report an error in this explanation" description={`Revision ${reporting?.revision ?? ""} by ${reporting?.authorName ?? ""}. Reports are stored privately; this version is held from recommendations until re-reviewed.`} />
    </div>
  );
}

function ExplanationCard({ e, problemId, onReport }: { e: Explanation; problemId: string; onReport: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const key = getGetProblemQueryKey(problemId);
  const patch = (helpful: boolean, delta: number) => qc.setQueryData<ProblemDetail>(key, (old) => old ? {
    ...old, explanations: old.explanations.map((x) => x.id === e.id ? { ...x, viewerHelpful: helpful, helpfulCount: Math.max(0, (x.helpfulCount ?? 0) + delta) } : x),
  } : old);
  const vote = useMutation({
    mutationFn: (helpful: boolean) => setHelpful(e.id, { helpful, revision: e.revision }),
    onMutate: (helpful) => { const prev = qc.getQueryData<ProblemDetail>(key); patch(helpful, helpful ? 1 : -1); return { prev }; },
    onError: (err, _h, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); toast({ title: "Vote not saved", description: errMessage(err, "Please try again."), variant: "destructive" }); },
    onSettled: () => invalidateAll(qc, [key, getGetRewardsQueryKey(), getGetLeaderboardQueryKey(), getGetContributionsQueryKey()]),
    onSuccess: (_r, helpful) => toast({
      title: helpful ? "Marked helpful" : "Helpful mark removed",
      description: helpful ? `${e.authorName} may earn XP from this vote.` : "Your vote was withdrawn.",
      action: <ToastAction altText="Undo" onClick={() => vote.mutate(!helpful)} data-testid="button-undo-helpful"><Undo2 className="mr-1 h-3.5 w-3.5" aria-hidden />Undo</ToastAction>,
    }),
  });
  const on = !!e.viewerHelpful;
  const count = e.helpfulCount ?? 0;
  return (
    <article className="rounded-3xl border bg-card p-5" data-testid={`card-explanation-${e.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{e.authorName}</span>
        <span className="inline-flex items-center gap-1 rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Passed AI review</span>
        {e.underReview && <span className="rounded-full border border-warn bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">Under review</span>}
        <span className="text-xs text-muted-foreground">{formatDate(e.updatedAt)}</span>
      </div>
      <MathContent className="mt-3">{e.content}</MathContent>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={(!e.canVote && !on) || vote.isPending} aria-pressed={on} onClick={() => vote.mutate(!on)} data-testid={`button-helpful-${e.id}`}
            title={e.canVote ? undefined : "You cannot vote on this explanation (for example, your own)."}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition-transform active:scale-95 disabled:opacity-50 ${on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/50"}`}>
            {vote.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Heart className={`h-4 w-4 ${on ? "fill-current" : ""}`} aria-hidden />}
            {on ? "Helpful" : "Mark helpful"}
          </button>
          <span className="text-sm text-muted-foreground" data-testid={`text-helpful-count-${e.id}`} aria-live="polite">{count} {count === 1 ? "learner" : "learners"} found this helpful</span>
        </div>
        <button type="button" onClick={onReport} className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-destructive" data-testid={`button-report-${e.id}`}><Flag className="h-3.5 w-3.5" aria-hidden />Report error</button>
      </div>
      {e.review && (
        <div className="mt-3 flex flex-wrap gap-3 rounded-xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
          <span className="font-semibold uppercase tracking-wider">AI review scores</span>
          <span>Correctness {e.review.correctness}/5</span><span>Reasoning {e.review.reasoning}/5</span><span>Clarity {e.review.clarity}/5</span><span className="font-semibold text-foreground">Combined {e.review.combined}/100</span>
        </div>
      )}
      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><Eye className="h-3.5 w-3.5" aria-hidden />AI review can miss errors. Helpful votes are from learners, not the reviewer.</p>
    </article>
  );
}
