import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useGetProblem, getGetProblemQueryKey, getListProblemsQueryKey, getGetContributionsQueryKey,
  saveDraft, reviewExplanation, publishExplanation, shareProblem, type Explanation, type ProblemDetail,
  getGetRewardsQueryKey, getGetLeaderboardQueryKey,
} from "@workspace/api-client-react";
import { ArrowLeft, BookOpen, Flag, Sigma, Globe2, HelpCircle, Loader2, Lock, PencilLine, Save, Send, ShieldCheck } from "lucide-react";
import { CommunityExplanations, ReportDialog } from "@/components/community";
import { PREFILL_KEY } from "@/pages/submit";
import { SolutionView, CheckedBadge } from "@/components/solution-view";
import { ReviewPanel } from "@/components/review-panel";
import { MathContent } from "@/components/math-content";
import { EquationDialog } from "@/components/equation-dialog";
import { insertEquation, type Selection } from "@/lib/equation-insert";
import { StatePill } from "@/components/state-pill";
import { useAiStatus } from "@/components/ai-status";
import { errFailure, errMessage, errStatus, formatDate, invalidateAll, stateMeta, type FailureView } from "@/lib/explain";
import { ReviewRecovery } from "@/components/review-recovery";

const MAX = 12000;

export default function ProblemPage() {
  const params = useParams<{ id: string }>();
  const id = params.id ?? "";
  const qc = useQueryClient();
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [savedRevision, setSavedRevision] = useState(0);
  const [notice, setNotice] = useState<{ tone: "warn" | "ok" | "err"; text: string; source?: "review"; failure?: FailureView } | null>(null);
  const dirty = content !== savedContent;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const key = getGetProblemQueryKey(id);
  const { data, isLoading, isError, error, refetch } = useGetProblem(id, {
    query: { queryKey: key, enabled: !!id, refetchInterval: 30_000, refetchOnWindowFocus: true },
  });
  const ai = useAiStatus();
  const draft = data?.draft ?? null;

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const selRef = useRef<Selection | null>(null);
  const [eqOpen, setEqOpen] = useState(false);
  const [eqError, setEqError] = useState<string | null>(null);
  useEffect(() => { setEqOpen(false); setEqError(null); selRef.current = null; }, [id]);
  const restoreCaret = (pos?: number) => requestAnimationFrame(() => {
    const t = textareaRef.current; if (!t || t.disabled) return;
    t.focus();
    const sel = pos !== undefined ? { start: pos, end: pos } : selRef.current;
    if (sel) t.setSelectionRange(sel.start, sel.end);
  });
  const openEquation = () => {
    const t = textareaRef.current;
    selRef.current = t ? { start: t.selectionStart, end: t.selectionEnd } : { start: content.length, end: content.length };
    setEqError(null); setEqOpen(true);
  };
  const closeEquation = (o: boolean) => { if (o) return; setEqOpen(false); setEqError(null); restoreCaret(); };
  const acceptEquation = (latex: string, display: boolean) => {
    const r = insertEquation(content, selRef.current, latex, display, MAX);
    if (!r.ok) { setEqError(r.reason === "too_long" ? `This would exceed the ${MAX.toLocaleString()} character limit by ${r.overBy?.toLocaleString()}. Shorten the equation or your text.` : "Write an equation first."); return; }
    setContent(r.value); if (notice?.tone === "ok") setNotice(null);
    setEqOpen(false); setEqError(null); restoreCaret(r.caret);
  };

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
    invalidateAll(qc, [getGetRewardsQueryKey(), getGetLeaderboardQueryKey()]);
  };
  const [, setLocation] = useLocation();
  const [reportRef, setReportRef] = useState(false);
  const share = useMutation({
    mutationFn: () => shareProblem(id),
    onSuccess: (p) => {
      qc.setQueryData<ProblemDetail>(key, (old) => (old ? { ...old, problem: p } : old));
      invalidateAll(qc, [key, getListProblemsQueryKey(), getGetContributionsQueryKey()]);
      setNotice({ tone: "ok", text: "Problem shared. Signed-in learners can now find it and any explanation you publish here." });
    },
    onError: (e) => setNotice({ tone: "err", text: errMessage(e, "Sharing failed. The problem is still private.") }),
  });

  const save = useMutation({
    mutationFn: (text: string) => saveDraft(id, { content: text, expectedRevision: savedRevision }),
    onSuccess: (exp, text) => { setSavedContent(text); setSavedRevision(exp.revision); applyDraft(exp); setNotice({ tone: "ok", text: `Saved privately as revision ${exp.revision}. Any earlier review no longer applies.` }); },
    onError: (e) => setNotice({ tone: "err", text: errStatus(e) === 409 ? "This draft changed elsewhere (another tab?). Copy your text, then reload the latest version." : errMessage(e, "Save failed. Your text is still here; try again.") }),
  });
  const review = useMutation({
    mutationFn: (eid: string) => reviewExplanation(eid),
    onMutate: () => setNotice(null),
    onSuccess: (exp) => { applyDraft(exp); setNotice(null); },
    onError: (e) => {
      qc.invalidateQueries({ queryKey: key });
      const failure = errFailure(e, "Review unavailable. Your draft is saved.");
      setNotice({ tone: "warn", source: "review", text: failure.message, failure });
    },
  });
  const publish = useMutation({
    mutationFn: (eid: string) => publishExplanation(eid),
    onSuccess: (exp) => { applyDraft(exp); const priv = data?.problem.shared === false; setNotice({ tone: "ok", text: priv ? "Published on this problem. The problem itself is still private, so no one else can see it until you choose Share problem." : "Published. Signed-in learners can now read your explanation." }); },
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
  const busy = save.isPending || review.isPending || publish.isPending || share.isPending;
  const clarify = !!problem.uncertainty;
  const isPrivate = problem.shared === false;
  const failure: FailureView | null = !review.isPending && !dirty
    ? draft?.state === "review_unavailable" && draft.failure ? draft.failure : notice?.source === "review" ? notice.failure ?? null : null
    : null;
  const aiOn = !!ai.data?.aiEnabled;
  const canReview = !clarify && !!draft && !dirty && !busy && aiOn && (draft.underReview || (draft.state !== "published" && draft.state !== "eligible")) && content.trim().length >= 20;
  const canPublish = !clarify && !isPrivate && !!draft && !dirty && !busy && draft.state === "eligible";

  return (
    <div className="space-y-8">
      <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground" data-testid="link-back"><ArrowLeft className="h-4 w-4" aria-hidden />All problems</Link>

      <header className="rise space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold capitalize">{problem.subject}</span>
          <CheckedBadge checked={problem.checked} />
          {problem.isOwner && <span data-testid="status-visibility" className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${isPrivate ? "bg-muted text-muted-foreground" : "border-primary/30 bg-accent text-accent-foreground"}`}>{isPrivate ? <><Lock className="h-3.5 w-3.5" aria-hidden />Private to you</> : <><Globe2 className="h-3.5 w-3.5" aria-hidden />Shared</>}</span>}
          {problem.tags.map((t) => <span key={t} className="text-xs text-primary">#{t}</span>)}
        </div>
        <h1 className="font-display text-3xl font-extrabold md:text-4xl" data-testid="text-problem-title">{problem.title}</h1>
        <div className="min-w-0 rounded-2xl border bg-card p-4 text-[0.95rem]" data-testid="text-problem"><MathContent code={problem.subject === "programming" && !problem.text.includes("```")}>{problem.text}</MathContent></div>
        {clarify && (
          <div role="alert" className="rounded-2xl border border-warn bg-warn-soft p-4 text-sm text-warn" data-testid="panel-clarification">
            <p className="flex items-center gap-2 font-semibold"><HelpCircle className="h-4 w-4" aria-hidden />This problem needs clarification</p>
            <p className="mt-1">{problem.uncertaintyReason || "The solver was not confident the problem is fully specified."} Review and publishing are paused until a clarified version is confirmed.</p>
            {problem.isOwner && <button type="button" onClick={() => { sessionStorage.setItem(PREFILL_KEY, problem.text); setLocation("/submit"); }} data-testid="button-clarify"
              className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Clarify and confirm a new version</button>}
          </div>
        )}
        <p className="text-sm text-muted-foreground">This page shows the worked solution. <Link href={`/practice/problem/${problem.id}`} className="inline-flex items-center gap-1 font-semibold text-primary underline" data-testid="link-practice"><PencilLine className="h-3.5 w-3.5" aria-hidden />Practise this problem with the tutor instead</Link></p>
        {problem.isOwner && isPrivate && (
          <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-share">
            <p className="text-sm"><span className="font-semibold">Only you can see this problem.</span> <span className="text-muted-foreground">Share it to let other learners explain it and read published explanations.</span></p>
            <button type="button" disabled={share.isPending || clarify} onClick={() => share.mutate()} data-testid="button-share"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border-2 border-primary px-4 py-2 text-sm font-semibold text-primary hover:bg-accent disabled:opacity-50">
              {share.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Globe2 className="h-4 w-4" aria-hidden />}Share problem
            </button>
          </div>
        )}
      </header>

      <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-6 lg:sticky lg:top-24 lg:self-start">
          <SolutionView problem={problem} />
          {!problem.checked && <p className="text-xs text-muted-foreground">AI-generated solutions are not manually checked examples and can contain mistakes.</p>}
          <button type="button" onClick={() => setReportRef(true)} data-testid="button-report-reference" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-destructive"><Flag className="h-4 w-4" aria-hidden />Report an error in this solution</button>
          <ReportDialog open={reportRef} onOpenChange={setReportRef} problemId={problem.id} title="Report an error in the worked solution" description={`Solution version ${problem.solutionVersion}. Reports are private and checked by a person.`} />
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
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="explanation" className="text-sm font-semibold">Your explanation <span className="font-normal text-muted-foreground">(source text)</span></label>
              <button type="button" onClick={openEquation} disabled={publish.isPending} data-testid="button-insert-equation"
                className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-sm font-semibold transition-colors hover:border-primary/50 hover:bg-accent hover:text-accent-foreground disabled:opacity-50">
                <Sigma className="h-4 w-4" aria-hidden />Insert equation
              </button>
            </div>
            <textarea ref={textareaRef} id="explanation" data-testid="input-explanation" value={content} maxLength={MAX} disabled={publish.isPending}
              onChange={(e) => { setContent(e.target.value); if (notice?.tone === "ok") setNotice(null); }}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); if (dirty && content.trim()) save.mutate(content); } }}
              rows={11} placeholder="Start with what the problem asks, then walk through why each step is allowed..."
              className="mt-2 w-full resize-y rounded-2xl border bg-background p-4 leading-relaxed outline-none focus:border-primary" />
            <div className="mt-3 rounded-xl border bg-background p-3" data-testid="explanation-preview" aria-labelledby="preview-h">
              <p id="preview-h" className="text-sm font-semibold">Live preview</p>
              <p className="mt-1 text-xs text-muted-foreground">Use $...$ for inline maths, $...$ for display maths, and backticks for code. Preview does not change your saved text.</p>
              <MathContent className="mt-3">{content || "Your explanation preview will appear here."}</MathContent>
            </div>
            <EquationDialog open={eqOpen} onOpenChange={closeEquation} onInsert={acceptEquation} error={eqError} />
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
            {draft && !dirty && draft.state !== "review_unavailable" && !failure && <p className="mt-3 text-sm text-muted-foreground">{stateMeta[draft.state].hint}</p>}
            {draft && data.explanations.some(e => e.id === draft.id && e.revision !== draft.revision) && (
              <details className="mt-3 rounded-xl border bg-secondary/50 p-3 text-sm">
                <summary className="cursor-pointer font-semibold">Your earlier approved version is still published</summary>
                <p className="mt-2 text-muted-foreground">This private revision will not replace it unless it passes review and you choose Publish again.</p>
                <MathContent className="mt-2">{data.explanations.find(e => e.id === draft.id)?.content ?? ""}</MathContent>
              </details>
            )}
            {failure && <ReviewRecovery failure={failure} canRetry={canReview} retrying={review.isPending} onRetry={() => draft && review.mutate(draft.id)} />}
            {clarify && draft && <p className="mt-3 text-sm text-warn">Review and publishing are paused while this problem needs clarification.</p>}
            {draft?.state === "eligible" && isPrivate && !dirty && <p className="mt-3 rounded-xl border border-primary/25 bg-accent/60 p-3 text-sm text-accent-foreground" data-testid="text-share-first">Ready, but this problem is private. {problem.isOwner ? "Choose Share problem above first; then Publish becomes available." : "Publishing opens once the owner shares the problem."}</p>}
            {draft?.state === "published" && isPrivate && <p className="mt-3 text-sm text-muted-foreground">Published, but not visible to anyone else until you share the problem.</p>}
            {notice && notice.source !== "review" && (
              <p role={notice.tone === "ok" ? "status" : "alert"} data-testid="text-notice"
                className={`mt-3 rounded-xl border p-3 text-sm ${notice.tone === "ok" ? "border-success bg-success-soft text-success" : notice.tone === "warn" ? "border-warn bg-warn-soft text-warn" : "border-destructive/30 bg-destructive/5 text-destructive"}`}>
                {notice.text}
              </p>
            )}
          </div>

          {draft?.review && !dirty && draft.state !== "review_unavailable" && <ReviewPanel review={draft.review} eligible={draft.state === "eligible" || draft.state === "published"} />}
          {draft?.review && dirty && <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">Your earlier feedback is hidden because the text changed. Save and review again to get feedback on this version.</p>}
        </section>
      </div>

      <section aria-labelledby="community-h" className="space-y-4">
        <h2 id="community-h" className="font-display text-2xl font-bold">How others explained it</h2>
        {problem.exampleExplanation && (
          <article className="rounded-3xl border bg-card p-5" data-testid="card-example">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold"><BookOpen className="h-3.5 w-3.5" aria-hidden />Example contribution</span>
              <span className="text-xs text-muted-foreground">Manually checked demonstration content. Not AI-generated, not a community member, never earns XP.</span>
            </div>
            <MathContent className="mt-3">{problem.exampleExplanation}</MathContent>
          </article>
        )}
        <CommunityExplanations problemId={problem.id} explanations={explanations} myDraftId={draft?.id} />
      </section>
    </div>
  );
}
