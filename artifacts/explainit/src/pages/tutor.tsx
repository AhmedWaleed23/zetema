import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useGetTutorSession, getGetTutorSessionQueryKey, getGetLearningRecordQueryKey, startTutorSession, setTutorMode, saveTutorDraft,
  prepareTutorReference, submitTutorTurn, revealTutorStep, startTutorFollowUp,
  TutorTurnInputHelp, type TutorSession, type TutorTurn, type TutorModeInputMode,
} from "@workspace/api-client-react";
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Footprints, HelpCircle, Lightbulb, Loader2, Lock, PencilLine, Save, Send } from "lucide-react";
import { MathContent } from "@/components/math-content";
import { AttemptEditor } from "@/components/attempt-editor";
import { errMessage, errStatus } from "@/lib/explain";

const MODES: { id: TutorModeInputMode; title: string; body: string; icon: typeof PencilLine }[] = [
  { id: "try", title: "Let me try", body: "Work on it yourself. Nothing is shown unless you ask.", icon: PencilLine },
  { id: "concept", title: "Teach me the concept", body: "A short idea, often from a different problem. Applying it stays yours.", icon: Lightbulb },
  { id: "steps", title: "Show me steps", body: "See one worked step at a time, or all of them, when you choose.", icon: Footprints },
];
const ACTION_LABEL: Record<string, string> = {
  check_move: "Checked what you asked", explain_concept: "An idea", reveal_step: "Worked step", compare_cases: "Try these cases",
  test_method: "Trace your method", verdict: "About your attempt", clarify: "A quick question", foothold: "A place to start", unavailable: "Not available",
};
const BASIS_LABEL: Record<string, string> = { rule: "Checked by rule", reviewed: "Reviewed material", model: "Model reply, can be wrong", none: "" };
const btn = "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50";
const quiet = `${btn} border bg-background hover:bg-secondary`;

function Code({ children }: { children: string }) {
  return <pre className="math-code mt-2 rounded-xl bg-secondary p-3"><code>{children}</code></pre>;
}

function Turn({ turn, onRetry, retryDisabled }: { turn: TutorTurn; onRetry?: () => void; retryDisabled?: boolean }) {
  const reply = turn.reply;
  return (
    <li className="space-y-2" data-testid={`turn-${turn.kind}`}>
      {turn.message && <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-accent px-4 py-2 text-sm text-accent-foreground"><span className="sr-only">You asked: </span>{turn.message}</p>}
      {turn.status === "pending" && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Preparing a reply. Your work is saved.</p>}
      {turn.status === "stale" && <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">A reply arrived for an earlier version of your attempt, so it was not shown.</p>}
      {turn.status === "unavailable" && (
        <div className="space-y-2 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn">
          <p>{turn.notice ?? "No reply was delivered for this request. Nothing was counted as help."}</p>
          {onRetry && <button type="button" className={quiet} disabled={retryDisabled} onClick={onRetry}>
            {turn.help === "check" && !turn.message ? "Retry check" : "Retry same question"}
          </button>}
        </div>
      )}
      {reply && (
        <article className="rounded-2xl border bg-card p-4" data-testid={`reply-${reply.action}`}>
          <header className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-secondary px-2.5 py-0.5 font-semibold">{ACTION_LABEL[reply.action]}</span>
            {reply.scope && <span className="rounded-full border px-2.5 py-0.5 font-medium" data-testid="reply-scope">Scope: {reply.scope}</span>}
            {reply.assessment === "uncertain" && <span className="rounded-full border border-warn bg-warn-soft px-2.5 py-0.5 font-medium text-warn">Not assessed</span>}
            {BASIS_LABEL[reply.basis] && <span className="text-muted-foreground">{BASIS_LABEL[reply.basis]}</span>}
          </header>
          <p className="mt-2 whitespace-pre-wrap text-[0.95rem] leading-relaxed">{reply.text}</p>
          {reply.steps?.map((s) => <div key={s.index} className="mt-3"><p className="text-sm font-semibold">Step {s.index}. {s.show}</p>{s.code && <Code>{s.code}</Code>}</div>)}
          {turn.notice && <p className="mt-2 flex gap-2 text-xs text-warn"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{turn.notice}</p>}
        </article>
      )}
    </li>
  );
}

export default function TutorPage() {
  const params = useParams<{ id?: string; problemId?: string; submissionId?: string }>();
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const sessionId = params.id ?? "";
  const key = getGetTutorSessionQueryKey(sessionId);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmReveal, setConfirmReveal] = useState<"next" | "all" | null>(null);
  const loadedFor = useRef<string | null>(null);
  const retry = useRef<{ payload: string; turnId: string } | null>(null);

  const start = useMutation({
    mutationFn: () => startTutorSession({ mode: "try", ...(params.problemId ? { problemId: params.problemId } : { submissionId: params.submissionId }) }),
    onSuccess: (s) => { qc.setQueryData(getGetTutorSessionQueryKey(s.id), s); setLocation(`/practice/${s.id}`, { replace: true }); },
  });
  const starting = !sessionId && (!!params.problemId || !!params.submissionId);
  useEffect(() => { if (starting && start.isIdle) start.mutate(); }, [starting, start]);

  const { data: session, isLoading, isError, error, refetch } = useGetTutorSession(sessionId, {
    query: { queryKey: key, enabled: !!sessionId, refetchOnWindowFocus: false,
      refetchInterval: (q) => (q.state.data?.turns.some((t) => t.status === "pending") ? 2500 : false) },
  });
  useEffect(() => {
    if (session && loadedFor.current !== session.id) { loadedFor.current = session.id; setDraft(session.draft); setMessage(""); setNotice(null); setConfirmReveal(null); }
  }, [session]);

  const apply = (s: TutorSession) => {
    qc.setQueryData(getGetTutorSessionQueryKey(s.id), s);
    qc.invalidateQueries({ queryKey: getGetLearningRecordQueryKey() });
    setNotice(null);
  };
  const fail = (fallback: string) => (e: unknown) => setNotice(errStatus(e) === 409 ? errMessage(e, fallback) : `${errMessage(e, fallback)} Your work is still here.`);
  const mode = useMutation({ mutationFn: (m: TutorModeInputMode) => setTutorMode(sessionId, { mode: m }), onSuccess: apply, onError: fail("Could not change mode.") });
  const save = useMutation({ mutationFn: () => saveTutorDraft(sessionId, { draft, expectedRevision: session!.revision }), onSuccess: apply, onError: fail("Could not save.") });
  const prepare = useMutation({ mutationFn: () => prepareTutorReference(sessionId), onSuccess: apply, onError: fail("Could not prepare a reference.") });
  const ask = useMutation({
    mutationFn: (input: { text: string; help?: TutorTurnInputHelp; retrying?: boolean }) => {
      const body = { revision: session!.revision, draft, ...(input.text ? { message: input.text } : {}), ...(input.help ? { help: input.help } : {}) };
      // A retry of the same request reuses its id, so the server returns the first result instead of acting twice.
      const payload = JSON.stringify(body);
      if (retry.current?.payload !== payload) retry.current = { payload, turnId: crypto.randomUUID() };
      return submitTutorTurn(sessionId, { ...body, turnId: retry.current.turnId });
    },
    onSuccess: (s, input) => { retry.current = null; if (!input.retrying) setMessage(""); apply(s); },
    onError: (e) => { if (errStatus(e) !== undefined) retry.current = null; fail("The tutor could not reply.")(e); },
  });
  const show = useMutation({
    mutationFn: (input: { amount: "next" | "all" | "why"; index?: number }) => revealTutorStep(sessionId, { turnId: crypto.randomUUID(), ...input }),
    onSuccess: (s) => { setConfirmReveal(null); apply(s); }, onError: fail("Could not show that."),
  });
  const follow = useMutation({
    mutationFn: () => startTutorFollowUp(sessionId),
    onSuccess: (s) => { apply(s); if (s.id !== sessionId) setLocation(`/practice/${s.id}`); }, onError: fail("Could not open another problem."),
  });
  const restart = useMutation({
    mutationFn: () => startTutorSession({ mode: "try", restartOf: sessionId }),
    onSuccess: (s) => { apply(s); setLocation(`/practice/${s.id}`); }, onError: fail("Could not start a new attempt."),
  });

  if (starting || isLoading) return start.isError
    ? <div role="alert" className="rounded-3xl border bg-card p-10 text-center"><p className="font-display text-xl font-bold">{errStatus(start.error) === 404 ? "Problem not found" : "Could not open practice"}</p><Link href="/explore" className="mt-4 inline-block rounded-full border px-4 py-2 text-sm font-semibold">Back to Explore</Link></div>
    : <div className="space-y-4" role="status" aria-label="Loading practice"><div className="h-10 w-2/3 animate-pulse rounded-xl bg-muted" /><div className="h-72 animate-pulse rounded-3xl bg-muted" /></div>;
  if (isError || !session) return (
    <div role="alert" className="rounded-3xl border bg-card p-10 text-center">
      <p className="font-display text-xl font-bold">{errStatus(error) === 404 ? "Practice session not found" : "Could not load this session"}</p>
      <div className="mt-4 flex justify-center gap-3">
        <button type="button" onClick={() => refetch()} className={`${btn} bg-primary text-primary-foreground`}>Try again</button>
        <Link href="/explore" className={quiet}>Back to Explore</Link>
      </div>
    </div>
  );

  const busy = mode.isPending || save.isPending || ask.isPending || show.isPending || follow.isPending || restart.isPending || session.turns.some((t) => t.status === "pending");
  const dirty = draft !== session.draft;
  const followUp = session.kind === "followup";
  const solved = session.stage === "solved";
  const { steps, reference } = session;
  const stepsOpen = session.mode === "steps" || steps.revealed.length > 0;
  const lastTurn = session.turns.at(-1);
  const retryTurn = !solved && session.aiAvailable && lastTurn?.status === "unavailable" && lastTurn.revision === session.revision ? lastTurn : null;
  const retryQuestion = retryTurn ? () => ask.mutate({ text: retryTurn.message,
    help: Object.values(TutorTurnInputHelp).find(help => help === retryTurn.help), retrying: true }) : undefined;
  const send = (help?: TutorTurnInputHelp) => ask.mutate({ text: help && help !== "check" ? "" : message.trim(), help });
  const reveal = (amount: "next" | "all") => {
    const warns = amount === "all" || steps.nextIsLast || steps.nextContainsAnswer;
    if (warns && confirmReveal !== amount) setConfirmReveal(amount); else show.mutate({ amount });
  };

  return (
    <div className="space-y-6">
      <Link href={followUp && session.parentSessionId ? `/practice/${session.parentSessionId}` : "/explore"} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground" data-testid="link-back">
        <ArrowLeft className="h-4 w-4" aria-hidden />{followUp ? "Back to the first problem" : "All problems"}
      </Link>

      <header className="rise space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-secondary px-2.5 py-0.5 font-semibold">{followUp ? "A different problem" : "Practice"}</span>
          <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-0.5 font-semibold text-muted-foreground"><Lock className="h-3.5 w-3.5" aria-hidden />Private to you</span>
          {session.attempt > 1 && <span className="rounded-full border px-2.5 py-0.5 font-medium">Attempt {session.attempt}</span>}
        </div>
        <h1 className="font-display text-3xl font-extrabold md:text-4xl" data-testid="text-practice-title">{session.problem.label}</h1>
        <div className="min-w-0 rounded-2xl border bg-card p-4 text-[0.95rem]" data-testid="text-practice-problem">
          <MathContent code={session.problem.subject === "programming" && session.problem.text.includes("\n")}>{session.problem.text}</MathContent>
        </div>
        {session.priorExposure.solutionSeen && <p className="text-sm text-muted-foreground" data-testid="text-prior-exposure">You have opened the worked solution for this problem before. You can still practise; your record notes it.</p>}
        {reference.status !== "ready" && (
          <div className={`rounded-2xl border p-4 text-sm ${reference.status === "pending" ? "bg-card" : "border-warn bg-warn-soft text-warn"}`} data-testid={`panel-reference-${reference.status}`}>
            <p className="flex items-start gap-2"><HelpCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>
              {reference.status === "needs_clarification" && <><span className="font-semibold">This problem is missing information. </span>{reference.note} You can still work on it and ask narrow questions, but attempts will not be marked right or wrong.</>}
              {reference.status === "pending" && <><span className="font-semibold">You can start now. </span>The tutor has no reference for this problem yet, so it can check single lines and calculations but not whole attempts.</>}
              {reference.status === "unavailable" && reference.note}
            </span></p>
            {reference.status !== "needs_clarification" && (
              <button type="button" disabled={prepare.isPending || !session.aiAvailable} onClick={() => prepare.mutate()} className={`${quiet} mt-3`} data-testid="button-prepare">
                {prepare.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{prepare.isPending ? "Preparing, this can take a minute" : "Prepare the tutor for this problem"}
              </button>
            )}
            {!session.aiAvailable && reference.status !== "needs_clarification" && <p className="mt-2 text-xs">The tutor model is not available right now, so a reference cannot be prepared.</p>}
          </div>
        )}
      </header>

      <div role="radiogroup" aria-label="How would you like to begin?" className="grid gap-3 md:grid-cols-3">
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={session.mode === m.id} disabled={busy} onClick={() => session.mode !== m.id && mode.mutate(m.id)} data-testid={`button-mode-${m.id}`}
            className={`rounded-2xl border-2 p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${session.mode === m.id ? "border-primary bg-accent/60" : "bg-card hover:border-primary/40"}`}>
            <span className="flex items-center gap-2 font-display text-lg font-bold"><m.icon className="h-5 w-5 text-primary" aria-hidden />{m.title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{m.body}</span>
          </button>
        ))}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2">
        <section aria-labelledby="work-h" className="min-w-0 space-y-3 rounded-3xl border-2 border-primary/25 bg-card p-5 lg:sticky lg:top-24 lg:self-start">
          <h2 id="work-h" className="font-display text-xl font-bold">Your work</h2>
          <p className="text-sm text-muted-foreground">Code, pseudocode or plain words are all fine. It stays here when help arrives.</p>
          <AttemptEditor key={session.id} value={draft} onChange={setDraft} programming={session.problem.subject === "programming"} />
          <p className="text-xs text-muted-foreground" aria-live="polite" data-testid="text-attempt-state">{dirty ? "Unsaved changes. They are saved when you ask or check." : session.revision ? `Saved, version ${session.revision}` : "Nothing saved yet"}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btn} bg-primary text-primary-foreground hover:opacity-90`} disabled={busy || !draft.trim()} onClick={() => send("check")} data-testid="button-check">
              {ask.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}Check my attempt
            </button>
            <button type="button" className={quiet} disabled={busy || !dirty} onClick={() => save.mutate()} data-testid="button-save-attempt"><Save className="h-4 w-4" aria-hidden />Save</button>
          </div>
          {session.firstAttemptRecorded && followUp && <p className="text-xs text-muted-foreground" data-testid="text-first-attempt">Your first answer here is recorded as it was. {session.practiceAfterFeedback ? "Anything you submit now counts as practice after feedback." : ""}</p>}
        </section>

        <section aria-labelledby="help-h" className="min-w-0 space-y-4">
          <h2 id="help-h" className="font-display text-xl font-bold">Help, when you want it</h2>
          {session.turns.length === 0 && !stepsOpen && <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground" data-testid="text-no-help">Nothing has been shown yet. Ask about one line, ask for an idea, or just work.</p>}
          <ol className="space-y-4" aria-live="polite" data-testid="list-turns">
            {session.turns.map((t) => <Turn key={t.id} turn={t} retryDisabled={busy || dirty}
              onRetry={t === retryTurn ? retryQuestion : undefined} />)}
          </ol>

          {stepsOpen && (
            <div className="rounded-2xl border bg-card p-4" data-testid="panel-steps">
              <h3 className="flex items-center gap-2 font-semibold"><Footprints className="h-4 w-4 text-primary" aria-hidden />Worked steps{steps.total !== null && <span className="text-sm font-normal text-muted-foreground">{steps.revealed.length} of {steps.total} shown</span>}</h3>
              {!steps.available && <p className="mt-2 text-sm text-muted-foreground">No worked steps are available for this problem yet.</p>}
              <ol className="mt-3 space-y-3">
                {steps.revealed.map((s) => (
                  <li key={s.index} data-testid={`shown-step-${s.index}`}>
                    <p className="text-sm font-semibold">Step {s.index}. {s.show}</p>
                    {s.code && <Code>{s.code}</Code>}
                    {s.why ? <p className="mt-2 rounded-xl bg-accent/60 p-3 text-sm" data-testid={`step-why-${s.index}`}><span className="font-semibold">Why: </span>{s.why}</p>
                      : s.hasWhy && <button type="button" disabled={busy} className="mt-2 text-sm font-semibold text-primary underline disabled:opacity-50" onClick={() => show.mutate({ amount: "why", index: s.index })} data-testid={`button-why-${s.index}`}>Show why this works</button>}
                  </li>
                ))}
              </ol>
              {steps.revealed.length > 0 && !steps.full && <p className="mt-3 text-sm text-muted-foreground">Before the next one: can you say in your own words why this step works, or write the next step yourself?</p>}
              {steps.available && !steps.full && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={quiet} disabled={busy} onClick={() => reveal("next")} data-testid="button-next-step">{confirmReveal === "next" ? "Yes, show it" : steps.revealed.length ? "Show the next step" : "Show the first step"}</button>
                  <button type="button" className={quiet} disabled={busy} onClick={() => reveal("all")} data-testid="button-all-steps">{confirmReveal === "all" ? "Yes, show everything" : "Show all steps"}</button>
                </div>
              )}
              {confirmReveal && <p role="alert" className="mt-2 text-sm text-warn" data-testid="text-reveal-warning">{confirmReveal === "all" ? "This shows the complete solution." : "The next step gives away the answer."} Press again to confirm.</p>}
              {session.solutionProblemId && <Link href={`/problems/${session.solutionProblemId}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary underline" data-testid="link-full-solution"><BookOpen className="h-4 w-4" aria-hidden />Open the full solution and write your own explanation of it</Link>}
            </div>
          )}

          {!solved && (
            <form className="rounded-2xl border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (message.trim()) send(); }}>
              <label htmlFor="question" className="text-sm font-semibold">Ask the tutor</label>
              <p className="text-xs text-muted-foreground">Say exactly what you want, for example "is this line valid Python?" or "don't tell me the answer".</p>
              <textarea id="question" data-testid="input-question" value={message} maxLength={2000} rows={2} onChange={(e) => setMessage(e.target.value)}
                className="mt-2 w-full resize-y rounded-xl border bg-background p-3 text-sm outline-none focus:border-primary" />
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="submit" className={`${btn} bg-primary text-primary-foreground hover:opacity-90`} disabled={busy || !message.trim()} data-testid="button-ask"><Send className="h-4 w-4" aria-hidden />Ask</button>
                <button type="button" className={quiet} disabled={busy} onClick={() => send("hint")} data-testid="button-hint">Give me a hint</button>
                <button type="button" className={quiet} disabled={busy} onClick={() => send("concept")} data-testid="button-concept">Explain an idea</button>
                {!stepsOpen && <button type="button" className={quiet} disabled={busy} onClick={() => send("step")} data-testid="button-step">Show a worked step</button>}
              </div>
            </form>
          )}
          {notice && <p role="alert" className="rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn" data-testid="text-practice-notice">{notice}{/another tab/.test(notice) && <button type="button" className="ml-2 font-semibold underline" onClick={() => { loadedFor.current = null; refetch(); }}>Load the latest version</button>}</p>}

          {solved && (
            <div className="rounded-2xl border border-success bg-success-soft p-4" data-testid="panel-solved">
              <p className="flex items-center gap-2 font-semibold text-success"><CheckCircle2 className="h-4 w-4" aria-hidden />{followUp ? "That completes this problem." : "You solved this one."}</p>
              {!followUp && session.followUp.status === "available" && <button type="button" className={`${btn} mt-3 bg-primary text-primary-foreground`} disabled={busy} onClick={() => follow.mutate()} data-testid="button-follow-up">{follow.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Try a different problem on your own<ArrowRight className="h-4 w-4" aria-hidden /></button>}
              {!followUp && session.followUp.status === "started" && session.followUp.sessionId && <Link href={`/practice/${session.followUp.sessionId}`} className={`${btn} mt-3 bg-primary text-primary-foreground`} data-testid="link-follow-up">Continue the next problem<ArrowRight className="h-4 w-4" aria-hidden /></Link>}
              {!followUp && session.followUp.status === "unavailable" && <p className="mt-2 text-sm" data-testid="text-follow-up-unavailable">{session.followUp.note}</p>}
              <p className="mt-3 text-sm"><Link href="/record" className="font-semibold underline" data-testid="link-record">See what was recorded about this work</Link></p>
            </div>
          )}
          <button type="button" className="text-sm text-muted-foreground underline disabled:opacity-50" disabled={busy} onClick={() => restart.mutate()} data-testid="button-restart">Start a new attempt at this problem (your history is kept)</button>
        </section>
      </div>
    </div>
  );
}
