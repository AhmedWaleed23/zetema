import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useGetProblem, getGetProblemQueryKey, getListProblemsQueryKey, getGetContributionsQueryKey,
  saveDraft, reviewExplanation, publishExplanation, type Explanation, type ProblemDetail,
} from "@workspace/api-client-react";
import { ArrowLeft, BookOpen, Eye, Loader2, Lock, Save, Send, ShieldCheck } from "lucide-react";
import { SolutionView, CheckedBadge } from "@/components/solution-view";
import { ReviewPanel } from "@/components/review-panel";
import { StatePill } from "@/components/state-pill";
import { useAiStatus } from "@/components/ai-status";
import { errMessage, errStatus, formatDate, stateMeta } from "@/lib/explain";

const MAX = 12000;

export default function ProblemPage() {
  const params = useParams<{ id: string }>();
  const id = params.id ?? "";
  const qc = useQueryClient();
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [savedRevision, setSavedRevision] = useState(0);
  const [notice, setNotice] = useState<{ tone: "warn" | "ok" | "err"; text: string } | null>(null);
  const dirty = content !== savedContent;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const key = getGetProblemQueryKey(id);
  const { data, isLoading, isError, error, refetch } = useGetProblem(id, {
    query: { queryKey: key, enabled: !!id, refetchInterval: () => (dirtyRef.current ? false : 30_000), refetchOnWindowFocus: () => !dirtyRef.current },
  });
  const ai = useAiStatus();
  const draft = data?.draft ?? null;

  const initFor = useRef<string | null>(null);
  useEffect(() => {
    if (data && (initFor.current !== id || !dirtyRef.current)) {
      initFor.current = id;
      const c = data.draft?.content ?? "";
      setContent(c); setSavedContent(c);
      setSavedRevision(data.draft?.revision ?? 0);
    }
  }, [data, id]);

  const applyDraft = (exp: Explanation) => {
    qc.setQueryData<ProblemDetail>(key, (old) => (old ? { ...old, draft: exp } : old));
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: getGetContributionsQueryKey() });
    qc.invalidateQueries({ queryKey: getListProblemsQueryKey() });
  };

  const save = useMutation({
    mutationFn: (text: string) => saveDraft(id, { content: text, expectedRevision: savedRevision }),
    onSuccess: (exp, text) => { setSavedContent(text); setSavedRevision(exp.revision); applyDraft(exp); setNotice({ tone: "ok", text: `Saved privately as revision ${exp.revision}. Any earlier review no longer applies.` }); },
    onError: (e) => setNotice({ tone: "err", text: errStatus(e) === 409 ? "This draft changed elsewhere (another tab?). Copy your text, then reload the latest version." : errMessage(e, "Save failed. Your text is still here; try again.") }),
  });
  const review = useMutation({
    mutationFn: (eid: string) => reviewExplanation(eid),
    onMutate: () => setNotice(null),
    onSuccess: (exp) => { applyDraft(exp); setNotice(null); },
    onError: (e) => { qc.invalidateQueries({ queryKey: key }); setNotice({ tone: "warn", text: errStatus(e) === 503 ? `Review unavailable right now. ${errMessage(e, "")} Your draft is saved and unchanged.` : errMessage(e, "Review failed. Your draft is preserved.") }); },
  });
  const publish = useMutation({
    mutationFn: (eid: string) => publishExplanation(eid),
    onSuccess: (exp) => { applyDraft(exp); setNotice({ tone: "ok", text: "Published. Signed-in learners can now read your explanation." }); },
    onError: (e) => { qc.invalidateQueries({ queryKey: key }); setNotice({ tone: "err", text: errMessage(e, "Publishing failed. Nothing was shared.") }); },
  });

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  if (isLoading) return <div className="space-y-4"><div className="h-10 w-2/3 animate-pulse rounded-xl bg-muted" /><div className="h-72 animate-pulse rounded-3xl bg-muted" /><div className="h-64 animate-pulse rounded-3xl bg-muted" /></div>;
  if (isError || !data) return (
    <div role="alert" className="rounded-3xl border bg-card p-10 text-center">
      <p className="font-display text-xl font-bold">{errStatus(error) === 404 ? "Problem not found" : "Could not load this problem"}</p>
      <div className="mt-4 flex justify-center gap-3">
        <button type="button" onClick={() => refetch()} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry">Try again</button>
        <Link href="/explore" className="rounded-full border px-4 py-2 text-sm font-semibold">Back to Explore</Link>
      </div>
    </div>
  );

  const { problem, explanations } = data;
  const busy = save.isPending || review.isPending || publish.isPending;
  const aiOn = !!ai.data?.aiEnabled;
  const canReview = !!draft && !dirty && !busy && aiOn && draft.state !== "published" && draft.state !== "eligible" && content.trim().length >= 20;
  const canPublish = !!draft && !dirty && !busy && draft.state === "eligible";
  const others = explanations.filter((e) => e.state === "published" && e.id !== draft?.id);

  return (
    <div className="space-y-8">
      <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground" data-testid="link-back"><ArrowLeft className="h-4 w-4" aria-hidden />All problems</Link>

      <header className="rise space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold capitalize">{problem.subject}</span>
          <CheckedBadge checked={problem.checked} />
          {problem.tags.map((t) => <span key={t} className="text-xs text-primary">#{t}</span>)}
        </div>
        <h1 className="font-display text-3xl font-extrabold md:text-4xl" data-testid="text-problem-title">{problem.title}</h1>
        <pre className="whitespace-pre-wrap break-words rounded-2xl border bg-card p-4 font-mono text-[0.95rem]" data-testid="text-problem">{problem.text}</pre>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <SolutionView problem={problem} />
        </div>

        <section aria-labelledby="editor-h" className="space-y-4">
          <div className="rounded-3xl border-2 border-primary/25 bg-card p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="editor-h" className="font-display text-xl font-bold">Write your explanation</h2>
              <span className="flex items-center gap-2">
                {draft && <StatePill state={draft.state} />}
                <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" aria-hidden />Private</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">One entry covering the whole solution. Plain English is fine; grammar does not decide the review.</p>
            <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-3">
              {["Why does this method apply?", "Why do the key steps work?", "Which assumptions matter?"].map((p) => <li key={p} className="rounded-xl bg-accent/70 px-3 py-2 text-accent-foreground">{p}</li>)}
            </ul>
            <label htmlFor="explanation" className="sr-only">Your explanation</label>
            <textarea id="explanation" data-testid="input-explanation" value={content} maxLength={MAX} disabled={publish.isPending}
              onChange={(e) => { setContent(e.target.value); if (notice?.tone === "ok") setNotice(null); }}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); if (dirty && content.trim()) save.mutate(content); } }}
              rows={11} placeholder="Start with what the problem asks, then walk through why each step is allowed..."
              className="mt-4 w-full resize-y rounded-2xl border bg-background p-4 leading-relaxed outline-none focus:border-primary" />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span aria-live="polite" data-testid="text-save-state">{dirty ? "Unsaved changes. Save before reviewing." : draft ? `Saved · revision ${draft.revision} · ${formatDate(draft.updatedAt)}` : "Not saved yet"}</span>
              <span>{content.length.toLocaleString()} / {MAX.toLocaleString()}</span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" data-testid="button-save" disabled={!dirty || !content.trim() || busy} onClick={() => save.mutate(content)}
                className="inline-flex items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-50">
                {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}Save draft
              </button>
              <button type="button" data-testid="button-review" disabled={!canReview} onClick={() => draft && review.mutate(draft.id)}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
                {review.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldCheck className="h-4 w-4" aria-hidden />}{review.isPending ? "Reviewing..." : "Review explanation"}
              </button>
              <button type="button" data-testid="button-publish" disabled={!canPublish} onClick={() => draft && publish.mutate(draft.id)}
                className="inline-flex items-center gap-2 rounded-full bg-[hsl(var(--success))] px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40">
                {publish.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}Publish
              </button>
            </div>
            {!aiOn && !ai.isLoading && (
              <p className="mt-3 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn" data-testid="text-ai-disabled">
                AI review is currently unavailable{ai.data?.message ? `: ${ai.data.message}` : "."} Paid AI is {ai.data?.paidAiEnabled ? "enabled" : "disabled"}. You can still write and save privately.
              </p>
            )}
            {draft && !dirty && <p className="mt-3 text-sm text-muted-foreground">{stateMeta[draft.state].hint}</p>}
            {notice && (
              <p role={notice.tone === "ok" ? "status" : "alert"} data-testid="text-notice"
                className={`mt-3 rounded-xl border p-3 text-sm ${notice.tone === "ok" ? "border-success bg-success-soft text-success" : notice.tone === "warn" ? "border-warn bg-warn-soft text-warn" : "border-destructive/30 bg-destructive/5 text-destructive"}`}>
                {notice.text}
              </p>
            )}
          </div>

          {draft?.review && !dirty && <ReviewPanel review={draft.review} eligible={draft.state === "eligible" || draft.state === "published"} />}
          {draft?.review && dirty && <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">Your earlier feedback is hidden because the text changed. Save and review again to get feedback on this version.</p>}
        </section>
      </div>

      <section aria-labelledby="community-h" className="space-y-4">
        <h2 id="community-h" className="font-display text-2xl font-bold">How others explained it</h2>
        {problem.exampleExplanation && (
          <article className="rounded-3xl border bg-card p-5" data-testid="card-example">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold"><BookOpen className="h-3.5 w-3.5" aria-hidden />Example contribution</span>
              <span className="text-xs text-muted-foreground">Prepared demonstration content. Not AI-reviewed, not a community member.</span>
            </div>
            <p className="mt-3 whitespace-pre-line leading-relaxed">{problem.exampleExplanation}</p>
          </article>
        )}
        {others.length === 0 ? (
          <div className="paper-dots rounded-3xl border border-dashed p-8 text-center text-sm text-muted-foreground">No learner has published an explanation here yet. Yours could be the first.</div>
        ) : others.map((e) => (
          <article key={e.id} className="rounded-3xl border bg-card p-5" data-testid={`card-explanation-${e.id}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{e.authorName}</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Passed AI review</span>
              <span className="text-xs text-muted-foreground">{formatDate(e.updatedAt)}</span>
            </div>
            <p className="mt-3 whitespace-pre-line leading-relaxed">{e.content}</p>
            {e.review && (
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span>Correctness {e.review.correctness}/5</span><span>Reasoning {e.review.reasoning}/5</span><span>Clarity {e.review.clarity}/5</span><span className="font-semibold text-foreground">Combined {e.review.combined}/100</span>
              </div>
            )}
            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><Eye className="h-3.5 w-3.5" aria-hidden />AI review can miss errors.</p>
          </article>
        ))}
      </section>
    </div>
  );
}
