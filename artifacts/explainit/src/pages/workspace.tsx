/**
 * Split-Screen Adaptive Practice Workbench (`/practice/:id`)
 *
 * Manages three client-side invariants:
 * - Optimistic draft saving via monotonically checked `revision` numbers (`SaveState = "conflict"`
 *   surfaces stale multi-tab edits instead of silently overwriting).
 * - Automatic `localStorage` draft backup keyed by session ID for crash/refresh recovery.
 * - Serialized request queue (`enqueue`) distinguishing local execution/reveals from AI `MODEL_ACTIONS`.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useGetTutorSession,
  getGetTutorSessionQueryKey,
  getGetLearningRecordQueryKey,
  getTutorSession,
  startTutorSession,
  saveTutorDraft,
  retryTutorPreparation,
  updateTutorProblem,
  submitTutorTurn,
  getTutorTurnDraft,
  startTutorFollowUp,
  type TutorSession,
  type TutorTurn,
  type TutorSelection,
  type TutorTurnInputAction,
  type TutorTurnDraft,
} from "@workspace/api-client-react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  CornerLeftUp,
  Loader2,
  MessageCircle,
  Pencil,
  Play,
  RotateCw,
  Send,
  X,
} from "lucide-react";
import {
  AttemptEditor,
  type AttemptEditorHandle,
  type EditorMark,
} from "@/components/attempt-editor";
import { ProblemText } from "@/components/workspace/problem-text";
import { ReplyBody, ACTION_LABEL } from "@/components/workspace/reply";
import { errMessage, errStatus } from "@/lib/explain";

type Outgoing = {
  turnId: string;
  action: TutorTurnInputAction;
  message: string;
  selection: TutorSelection | null;
  input: string;
  stepIndex?: number;
  draft: string;
  failed: string | null;
};
type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
const primary = "ws-btn bg-primary text-primary-foreground hover:opacity-90";
const quiet = "ws-btn border bg-card hover:bg-secondary";
const MODEL_ACTIONS = ["ask", "explain", "hint", "check"];
const backupKey = (id: string) => `explainit:draft:${id}`;
const clip = (text: string, n = 60) =>
  text.length > n ? `${text.slice(0, n - 1)}…` : text;

function errData(e: unknown): { classification?: string } {
  return e &&
    typeof e === "object" &&
    "data" in e &&
    e.data &&
    typeof e.data === "object"
    ? (e.data as { classification?: string })
    : {};
}

export default function WorkspacePage() {
  const params = useParams<{
    id?: string;
    problemId?: string;
    submissionId?: string;
  }>();
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const sessionId = params.id ?? "";
  const key = getGetTutorSessionQueryKey(sessionId);

  const start = useMutation({
    mutationFn: () =>
      startTutorSession(
        params.problemId
          ? { problemId: params.problemId }
          : { submissionId: params.submissionId },
      ),
    onSuccess: (s) => {
      qc.setQueryData(getGetTutorSessionQueryKey(s.id), s);
      setLocation(`/practice/${s.id}`, { replace: true });
    },
  });
  const starting = !sessionId && (!!params.problemId || !!params.submissionId);
  useEffect(() => {
    if (starting && start.isIdle) start.mutate();
  }, [starting, start]);

  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const {
    data: session,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetTutorSession(sessionId, {
    query: {
      queryKey: key,
      enabled: !!sessionId,
      refetchOnWindowFocus: false,
      refetchInterval: (q) =>
        q.state.data &&
        (q.state.data.plan.status === "preparing" ||
          q.state.data.turns.some((t) => t.status === "pending"))
          ? 2500
          : false,
    },
  });

  const [draft, setDraftState] = useState("");
  const draftRef = useRef("");
  const revision = useRef(-1);
  const serverDraft = useRef("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [conflict, setConflict] = useState<TutorSession | null>(null);
  const [restored, setRestored] = useState(false);
  const [view, setView] = useState<"work" | "tutor">("work");
  const [unread, setUnread] = useState(false);
  const [reference, setReference] = useState<TutorSelection | null>(null);
  const [message, setMessage] = useState("");
  const [runInput, setRunInput] = useState<string | null>(null);
  const [mark, setMark] = useState<EditorMark | null>(null);
  const [problemSel, setProblemSel] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<TutorTurnDraft | null>(null);
  const [plainText, setPlainText] = useState<boolean | null>(null);
  const [editingProblem, setEditingProblem] = useState<string | null>(null);
  const [clarification, setClarification] = useState("");
  const [problemCollapsed, setProblemCollapsed] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(null);
  const editor = useRef<AttemptEditorHandle>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const problemBox = useRef<HTMLDivElement>(null);
  const scrollAt = useRef({ work: 0, tutor: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // Saves and turns go to the server one at a time, in the order the student acted.
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(job, job);
    chain.current = next.catch(() => undefined);
    return next;
  }, []);

  const adopt = useCallback(
    (s: TutorSession) => {
      if (s.revision >= revision.current) {
        revision.current = s.revision;
        serverDraft.current = s.draft;
      }
      qc.setQueryData(getGetTutorSessionQueryKey(s.id), s);
    },
    [qc],
  );
  const setDraft = useCallback(
    (text: string) => {
      draftRef.current = text;
      setDraftState(text);
      setSaveState(text === serverDraft.current ? "saved" : "dirty");
      try {
        localStorage.setItem(
          backupKey(sessionId),
          JSON.stringify({ text, at: Date.now() }),
        );
      } catch {
        /* storage is a convenience only */
      }
    },
    [sessionId],
  );

  useEffect(() => {
    if (!session) return;
    if (session.revision >= revision.current) {
      revision.current = session.revision;
      serverDraft.current = session.draft;
    }
    if (loadedFor.current === session.id) return;
    loadedFor.current = session.id;
    revision.current = session.revision;
    serverDraft.current = session.draft;
    let text = session.draft,
      fromDevice = false;
    try {
      const kept = JSON.parse(
        localStorage.getItem(backupKey(session.id)) ?? "null",
      ) as { text: string } | null;
      if (
        kept &&
        typeof kept.text === "string" &&
        kept.text !== session.draft &&
        kept.text.trim()
      ) {
        text = kept.text;
        fromDevice = true;
      }
    } catch {
      /* ignore */
    }
    draftRef.current = text;
    setDraftState(text);
    setSaveState(fromDevice ? "dirty" : "saved");
    setRestored(fromDevice);
    setMessage("");
    setReference(null);
    setOutgoing([]);
    setNotice(null);
    setRunInput(null);
    setView("work");
    setUnread(false);
    setPlainText(null);
    setConflict(null);
    setProblemCollapsed(false);
    setSelectedCaseId(null);
  }, [session]);

  const save = useCallback(
    () =>
      enqueue(async () => {
        if (draftRef.current === serverDraft.current) {
          setSaveState("saved");
          return;
        }
        setSaveState("saving");
        try {
          adopt(
            await saveTutorDraft(sessionId, {
              draft: draftRef.current,
              expectedRevision: revision.current,
            }),
          );
          setSaveState(
            draftRef.current === serverDraft.current ? "saved" : "dirty",
          );
        } catch (e) {
          if (errStatus(e) === 409) {
            const latest = await getTutorSession(sessionId).catch(() => null);
            if (latest && latest.draft === draftRef.current) {
              adopt(latest);
              setSaveState("saved");
            } else if (latest) {
              setConflict(latest);
              setSaveState("conflict");
            } else setSaveState("error");
          } else setSaveState("error");
        }
      }),
    [adopt, enqueue, sessionId],
  );
  useEffect(() => {
    if (saveState !== "dirty" || !sessionId) return;
    const timer = window.setTimeout(save, 1200);
    return () => window.clearTimeout(timer);
  }, [draft, saveState, save, sessionId]);
  useEffect(() => {
    const online = () => {
      if (draftRef.current !== serverDraft.current) save();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [save]);

  const switchView = useCallback((next: "work" | "tutor") => {
    if (viewRef.current === next) return;
    scrollAt.current[viewRef.current] = window.scrollY;
    setView(next);
    if (next === "tutor") setUnread(false);
    window.requestAnimationFrame(() =>
      window.scrollTo(0, scrollAt.current[next]),
    );
  }, []);

  const send = useCallback(
    (
      item: Omit<Outgoing, "turnId" | "failed" | "draft"> & { turnId?: string },
    ) => {
      const turnId = item.turnId ?? crypto.randomUUID();
      const entry: Outgoing = {
        ...item,
        turnId,
        draft: draftRef.current,
        failed: null,
      };
      setOutgoing((list) => [
        ...list.filter((o) => o.turnId !== turnId),
        entry,
      ]);
      setNotice(null);
      enqueue(async () => {
        try {
          const s = await submitTutorTurn(sessionId, {
            turnId,
            revision: revision.current,
            draft: entry.draft,
            action: entry.action,
            ...(entry.message ? { message: entry.message } : {}),
            ...(entry.selection ? { selection: entry.selection } : {}),
            ...(entry.input ? { input: entry.input } : {}),
            ...(entry.stepIndex ? { stepIndex: entry.stepIndex } : {}),
          });
          adopt(s);
          if (draftRef.current === serverDraft.current) setSaveState("saved");
          setOutgoing((list) => list.filter((o) => o.turnId !== turnId));
          qc.invalidateQueries({ queryKey: getGetLearningRecordQueryKey() });
          if (viewRef.current === "work" && entry.action !== "run")
            setUnread(true);
        } catch (e) {
          const status = errStatus(e),
            kind = errData(e).classification;
          if (status === 409 && kind === "revision_conflict") {
            const latest = await getTutorSession(sessionId).catch(() => null);
            if (latest) {
              setConflict(latest);
              setSaveState("conflict");
            }
            setOutgoing((list) =>
              list.map((o) =>
                o.turnId === turnId
                  ? {
                      ...o,
                      failed:
                        "Not sent: this problem was changed in another tab. Choose which text to keep, then send again.",
                    }
                  : o,
              ),
            );
          } else if (status === 409) {
            setOutgoing((list) => list.filter((o) => o.turnId !== turnId));
            setNotice(errMessage(e, "A reply is still being prepared."));
            if (entry.message) setMessage(entry.message);
          } else {
            setOutgoing((list) =>
              list.map((o) =>
                o.turnId === turnId
                  ? {
                      ...o,
                      failed:
                        status === undefined
                          ? "Not sent: the connection dropped. Your question and your work are kept on this device."
                          : errMessage(
                              e,
                              "The request failed. Your work is kept.",
                            ),
                    }
                  : o,
              ),
            );
          }
        }
      });
    },
    [adopt, enqueue, qc, sessionId],
  );

  const act = (
    action: TutorTurnInputAction,
    extra: Partial<
      Pick<Outgoing, "message" | "selection" | "input" | "stepIndex">
    > = {},
  ) => {
    send({
      action,
      message: extra.message ?? "",
      selection: extra.selection ?? null,
      input: extra.input ?? "",
      stepIndex: extra.stepIndex,
    });
    // A question about a line or a check brings its answer into view; a run reports under the editor.
    if (action !== "run") switchView("tutor");
  };
  const ask = (action: "ask" | "explain" | "hint") => {
    const text = message.trim();
    if (action === "ask" && !text && !reference) return;
    act(action, { message: text, selection: reference });
    setMessage("");
    setReference(null);
  };
  const refer = (selection: TutorSelection) => {
    setReference(selection);
    switchView("tutor");
    window.requestAnimationFrame(() => composer.current?.focus());
  };
  const backToLine = (line: number | null) => {
    switchView("work");
    window.requestAnimationFrame(() =>
      line ? editor.current?.goToLine(line) : editor.current?.focus(),
    );
  };

  const prepare = useMutation({
    mutationFn: () => retryTutorPreparation(sessionId),
    onSuccess: adopt,
    onError: (e) => setNotice(errMessage(e, "Could not retry.")),
  });
  const fixProblem = useMutation({
    mutationFn: (input: { text?: string; clarification?: string }) =>
      updateTutorProblem(sessionId, input),
    onSuccess: (s) => {
      adopt(s);
      setEditingProblem(null);
      setClarification("");
    },
    onError: (e) => setNotice(errMessage(e, "Could not update the problem.")),
  });
  const follow = useMutation({
    mutationFn: () => startTutorFollowUp(sessionId),
    onSuccess: (s) => {
      adopt(s);
      qc.invalidateQueries({ queryKey: getGetLearningRecordQueryKey() });
      if (s.id !== sessionId) setLocation(`/practice/${s.id}`);
    },
    onError: (e) => setNotice(errMessage(e, "Could not open a new problem.")),
  });
  const openSnapshot = (turnId: string) =>
    getTutorTurnDraft(sessionId, turnId).then(setSnapshot, () =>
      setNotice("That earlier draft could not be loaded."),
    );

  useEffect(() => {
    const onSelect = () => {
      const sel = window.getSelection(),
        box = problemBox.current;
      const inside =
        !!sel &&
        !!box &&
        !sel.isCollapsed &&
        box.contains(sel.anchorNode) &&
        box.contains(sel.focusNode);
      setProblemSel(
        inside ? sel!.toString().trim().slice(0, 600) || null : null,
      );
    };
    document.addEventListener("selectionchange", onSelect);
    return () => document.removeEventListener("selectionchange", onSelect);
  }, []);

  const lastTurn = session?.turns[session.turns.length - 1];
  const turnCount = `${session?.turns.length ?? 0}:${outgoing.length}:${lastTurn?.id}:${lastTurn?.status}`;
  useLayoutEffect(() => {
    const box = transcript.current;
    if (box) box.scrollTo({ top: box.scrollHeight });
    if (
      viewRef.current === "tutor" &&
      window.matchMedia("(max-width: 1023px)").matches
    )
      window.scrollTo({ top: document.body.scrollHeight });
  }, [turnCount, view]);
  useEffect(() => {
    if (session && runInput === null && session.plan.runTemplate)
      setRunInput(session.plan.runTemplate);
  }, [session, runInput]);

  const deliveredChecks = (session?.turns ?? []).filter(
    (t) => t.kind !== "run" && t.action === "check" && t.status === "delivered",
  );
  const latestCheck = deliveredChecks[deliveredChecks.length - 1];
  const latestCheckId = latestCheck?.id ?? null;
  const visibleCheckCases = (latestCheck?.reply?.cases ?? []).filter(
    (c) => c.outcome !== "hidden",
  );
  useEffect(() => {
    if (!latestCheckId) {
      setSelectedCaseId(null);
      return;
    }
    const cases = (latestCheck?.reply?.cases ?? []).filter(
      (c) => c.outcome !== "hidden",
    );
    if (!cases.length) {
      setSelectedCaseId(null);
      return;
    }
    const firstFail = cases.find((c) => c.outcome !== "match");
    setSelectedCaseId((firstFail ?? cases[0]!).id);
  }, [latestCheckId, latestCheck]);

  if (starting || isLoading)
    return start.isError ? (
      <div
        role="alert"
        className="mx-auto mt-10 max-w-md rounded-2xl border bg-card p-8 text-center"
      >
        <p className="font-display text-xl font-bold">
          {errStatus(start.error) === 404
            ? "Problem not found"
            : "Could not open the workspace"}
        </p>
        <Link href="/home" className={`${quiet} mt-4`}>
          Back to home
        </Link>
      </div>
    ) : (
      <div
        className="space-y-4 p-6"
        role="status"
        aria-label="Opening your workspace"
      >
        <div className="h-9 w-1/2 animate-pulse rounded-lg bg-muted" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  if (isError || !session)
    return (
      <div
        role="alert"
        className="mx-auto mt-10 max-w-md rounded-2xl border bg-card p-8 text-center"
      >
        <p className="font-display text-xl font-bold">
          {errStatus(error) === 404
            ? "Practice session not found"
            : "Could not load this session"}
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <button type="button" onClick={() => refetch()} className={primary}>
            Try again
          </button>
          <Link href="/home" className={quiet}>
            Back to home
          </Link>
        </div>
      </div>
    );

  const { plan } = session;
  const isPython = plainText === null ? plan.language === "python" : !plainText;
  const followUp = session.kind === "followup",
    solved = session.stage === "solved";
  const shownIds = new Set(session.turns.map((t) => t.id));
  const waiting = outgoing.filter((o) => !shownIds.has(o.turnId));
  const modelBusy =
    waiting.some((o) => MODEL_ACTIONS.includes(o.action) && !o.failed) ||
    session.turns.some((t) => t.status === "pending" && t.kind !== "run");
  const runs = session.turns.filter((t) => t.kind === "run");
  const lastRun = runs[runs.length - 1];
  const runPending =
    waiting.some((o) => o.action === "run" && !o.failed) ||
    lastRun?.status === "pending";
  const conversation = session.turns.filter((t) => t.kind !== "run");
  const lastCheck = [...conversation]
    .reverse()
    .find((t) => t.action === "check" && t.status === "delivered");
  const selectedCase =
    visibleCheckCases.find((c) => c.id === selectedCaseId) ??
    visibleCheckCases[0] ??
    null;
  const modKey =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform)
      ? "⌘"
      : "Ctrl";
  const lineOf = (quote: string | null | undefined) => {
    if (!quote) return null;
    const i = draft
      .split("\n")
      .findIndex((l) => l.includes(quote.split("\n")[0]!.trim()));
    return i >= 0 ? i + 1 : null;
  };
  const stepLabel = !plan.stepsAvailable
    ? null
    : plan.singleStep
      ? "Show the worked answer (this task has one step)"
      : plan.nextContainsAnswer
        ? "Show the next step (it gives the answer)"
        : session.steps.shown.length
          ? "Show the next step"
          : "Show one step";
  const retryTurn = (t: TutorTurn) =>
    send({
      turnId: t.status === "delivered" ? undefined : t.id,
      action: t.action,
      message: t.message,
      selection: t.selection,
      input: t.input ?? "",
    });
  const saveLabel: Record<SaveState, string> = {
    saved: session.revision ? "Saved" : "Nothing written yet",
    dirty: "Unsaved changes, kept on this device",
    saving: "Saving…",
    error: "Not saved to the server. Kept on this device.",
    conflict: "Changed in another tab",
  };

  return (
    <div className="ws" data-view={view}>
      <div
        role="tablist"
        aria-label="Workspace view"
        className="ws-tabs lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === "work"}
          aria-controls="ws-work"
          onClick={() => switchView("work")}
          data-testid="tab-work"
        >
          Work
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "tutor"}
          aria-controls="ws-tutor"
          onClick={() => switchView("tutor")}
          data-testid="tab-tutor"
        >
          Tutor
          {unread && (
            <span
              className="ml-1.5 inline-block h-2 w-2 rounded-full bg-primary"
              aria-label="Reply ready"
            />
          )}
        </button>
      </div>

      <section
        id="ws-work"
        aria-label="Your work"
        className={`ws-col ws-work ${view === "work" ? "" : "max-lg:hidden"}`}
      >
        <div className="px-4 pt-5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {followUp && session.parentSessionId ? (
                <Link
                  href={`/practice/${session.parentSessionId}`}
                  className="underline hover:text-foreground"
                  data-testid="link-back"
                >
                  Back to the first problem
                </Link>
              ) : (
                <Link href="/home" className="underline hover:text-foreground" data-testid="link-back">
                  Home
                </Link>
              )}
              <span>
                {followUp ? "New problem" : "Practice"} · private to you
                {session.attempt > 1 ? ` · attempt ${session.attempt}` : ""}
              </span>
            </p>
            {!followUp && editingProblem === null && (
              <button
                type="button"
                className="text-xs text-muted-foreground underline hover:text-foreground"
                onClick={() => {
                  setProblemCollapsed(false);
                  setEditingProblem(session.problem.text);
                }}
                data-testid="button-edit-problem"
              >
                Fix problem text
              </button>
            )}
          </div>

          <div className="mt-2 flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <h1
                className="font-display text-2xl font-extrabold leading-tight text-[#171B2C] sm:text-[1.6rem]"
                data-testid="text-practice-title"
              >
                {plan.title ?? session.problem.title}
              </h1>
              {plan.status === "ready" &&
                !plan.note &&
                plan.language === "python" &&
                plan.checkedCases > 0 && (
                  <span
                    data-testid="plan-evidence"
                    title={`Checks for this problem use ${plan.checkedCases} test inputs whose expected results were confirmed by running two separate solutions.`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#A8DFC4] bg-[#E5F5EC] px-2.5 py-0.5 text-xs font-semibold text-[#1F7A52]"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    {plan.checkedCases} dual-verified checks
                  </span>
                )}
            </div>
            <button
              type="button"
              onClick={() => setProblemCollapsed((c) => !c)}
              aria-expanded={!problemCollapsed}
              data-testid="button-collapse-problem"
              className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E4DDD0] bg-[#FAF8F3] px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {problemCollapsed ? (
                <>
                  Expand <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                </>
              ) : (
                <>
                  Collapse <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                </>
              )}
            </button>
          </div>

          {!problemCollapsed && (
            <>
              <div
                ref={problemBox}
                className="mt-2.5"
                data-testid="text-practice-problem"
              >
                <ProblemText
                  text={session.problem.text}
                  maths={plan.language === "text"}
                />
              </div>
              {problemSel && (
                <div className="mt-1.5 flex items-center text-sm">
                  <button
                    type="button"
                    className="ws-link"
                    onClick={() =>
                      refer({ source: "problem", text: problemSel, line: null })
                    }
                    data-testid="button-ask-problem"
                  >
                    <CornerDownRight className="h-4 w-4" aria-hidden />
                    Ask about “{clip(problemSel, 40)}”
                  </button>
                </div>
              )}
            </>
          )}
          {!followUp && editingProblem !== null && (
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                fixProblem.mutate({ text: editingProblem });
              }}
            >
              <label htmlFor="problem-fix" className="text-sm font-semibold">
                Correct the problem text
              </label>
              <textarea
                id="problem-fix"
                value={editingProblem}
                onChange={(e) => setEditingProblem(e.target.value)}
                rows={6}
                maxLength={8000}
                spellCheck={false}
                className="w-full rounded-xl border border-[#E4DDD0] bg-[#FAF8F3] p-3.5 font-sans text-[0.95rem] leading-relaxed outline-none focus:border-primary"
                data-testid="input-problem-fix"
              />
              <p className="text-xs text-muted-foreground">
                The tutor prepares again for the corrected wording. Your draft
                and the conversation so far are kept.
              </p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className={primary}
                  disabled={
                    fixProblem.isPending || editingProblem.trim().length < 10
                  }
                >
                  {fixProblem.isPending && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  )}
                  Save correction
                </button>
                <button
                  type="button"
                  className={quiet}
                  onClick={() => setEditingProblem(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          <PlanStatus
            session={session}
            onRetry={() => prepare.mutate()}
            retrying={prepare.isPending}
            clarification={clarification}
            setClarification={setClarification}
            onClarify={() => fixProblem.mutate({ clarification })}
            clarifying={fixProblem.isPending}
          />
        </div>

        <div className="mt-4 sm:px-6">
          <div className="flex items-center justify-between px-4 pb-1.5 text-xs text-muted-foreground sm:px-0">
            <span
              aria-live="polite"
              data-testid="text-attempt-state"
              className={
                saveState === "error" || saveState === "conflict"
                  ? "font-semibold text-warn"
                  : ""
              }
            >
              Your draft · {saveLabel[saveState]}
              {saveState === "error" && (
                <button type="button" className="ml-2 underline" onClick={save}>
                  Retry saving
                </button>
              )}
            </span>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={!isPython}
                onChange={(e) => setPlainText(e.target.checked)}
                data-testid="toggle-plain"
              />
              Plain text or pseudocode
            </label>
          </div>
          <div className="relative">
            <AttemptEditor
              ref={editor}
              value={draft}
              onChange={setDraft}
              python={isPython}
              onMark={setMark}
              onCheckShortcut={() => {
                if (!modelBusy && draft.trim() && !conflict) act("check");
              }}
              onRunShortcut={() => {
                if (plan.language === "python" && isPython && !runPending && draft.trim()) {
                  act("run", { input: (runInput ?? "").trim() });
                }
              }}
            />
            {mark && (
              <div
                style={{ top: mark.top ?? 10 }}
                className="absolute right-3 z-10 flex items-center gap-2 rounded-full border border-[#E4DDD0] bg-white/95 px-3 py-1 text-xs font-semibold text-[#171B2C] shadow-md backdrop-blur"
                data-testid="floating-line-actions"
              >
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                  onClick={() =>
                    refer({ source: "draft", text: mark.text, line: mark.line })
                  }
                  data-testid="button-ask-line"
                >
                  <CornerDownRight className="h-3.5 w-3.5" aria-hidden />
                  Ask about Line {mark.line}
                </button>
                <span className="h-3.5 w-px bg-[#E4DDD0]" aria-hidden />
                <button
                  type="button"
                  className="text-foreground/80 hover:text-primary disabled:opacity-45"
                  disabled={modelBusy}
                  onClick={() =>
                    act("hint", {
                      selection: {
                        source: "draft",
                        text: mark.text,
                        line: mark.line,
                      },
                      message: message.trim(),
                    })
                  }
                  data-testid="button-inline-hint"
                >
                  Hint
                </button>
              </div>
            )}
          </div>
          {restored && (
            <p
              className="px-4 pt-1.5 text-xs text-muted-foreground sm:px-0"
              data-testid="text-restored"
            >
              Restored unsaved changes kept on this device.{" "}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setDraft(serverDraft.current);
                  setRestored(false);
                }}
              >
                Use the last saved version instead
              </button>
            </p>
          )}
          {conflict && (
            <div
              role="alert"
              className="mx-4 mt-2 rounded-lg border border-warn bg-warn-soft p-3 text-sm sm:mx-0"
              data-testid="panel-conflict"
            >
              <p className="font-semibold text-warn">
                This draft was also changed in another tab.
              </p>
              <details className="mt-1">
                <summary className="cursor-pointer text-sm underline">
                  Show the other version
                </summary>
                <pre className="math-code mt-2 max-h-48 overflow-auto rounded-md bg-card p-2">
                  {conflict.draft || "(empty)"}
                </pre>
              </details>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={quiet}
                  onClick={() => {
                    revision.current = conflict.revision;
                    serverDraft.current = conflict.draft;
                    setConflict(null);
                    setSaveState("dirty");
                    save();
                  }}
                  data-testid="button-keep-mine"
                >
                  Keep what is in this editor
                </button>
                <button
                  type="button"
                  className={quiet}
                  onClick={() => {
                    adopt(conflict);
                    setDraft(conflict.draft);
                    setConflict(null);
                  }}
                  data-testid="button-use-saved"
                >
                  Use the other version
                </button>
              </div>
            </div>
          )}

          {visibleCheckCases.length > 0 && (
            <div className="mt-3 px-4 sm:px-0" data-testid="test-strip">
              <div className="flex flex-wrap items-center gap-1.5">
                {visibleCheckCases.map((c, idx) => {
                  const ok = c.outcome === "match";
                  const active = selectedCase?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCaseId(c.id)}
                      data-testid={`test-pill-${idx + 1}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold transition ${
                        ok
                          ? "border-[#A8DFC4] bg-[#E5F5EC] text-[#1F7A52]"
                          : "border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]"
                      } ${active ? "ring-2 ring-primary/35 ring-offset-1" : "opacity-85 hover:opacity-100"}`}
                    >
                      <span>{idx + 1}</span>
                      <span>{ok ? "✓" : "✗"}</span>
                    </button>
                  );
                })}
              </div>
              {selectedCase && (
                <div
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4DDD0] bg-[#FAF8F3] px-3.5 py-2.5 text-xs"
                  data-testid="test-strip-detail"
                >
                  <div className="min-w-0 flex-1 space-y-1 font-mono">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <span className="font-sans font-semibold text-muted-foreground">Input: </span>
                        {selectedCase.input}
                      </span>
                      <span>
                        <span className="font-sans font-semibold text-muted-foreground">Yours: </span>
                        <span className={selectedCase.outcome === "match" ? "text-[#1F7A52] font-semibold" : "text-[#B91C1C] font-semibold"}>
                          {selectedCase.returned ?? (selectedCase.error ? "error" : "None")}
                        </span>
                      </span>
                      {selectedCase.expected !== null && (
                        <span>
                          <span className="font-sans font-semibold text-muted-foreground">Expected: </span>
                          {selectedCase.expected}
                        </span>
                      )}
                    </div>
                    {selectedCase.error && (
                      <p className="font-sans text-[11.5px] text-[#B91C1C]">{selectedCase.error}</p>
                    )}
                  </div>
                  {plan.language === "python" && isPython && (
                    <button
                      type="button"
                      disabled={runPending || !draft.trim()}
                      onClick={() => {
                        setRunInput(selectedCase.input);
                        act("run", { input: selectedCase.input });
                      }}
                      data-testid="button-run-case"
                      className="shrink-0 rounded-lg border border-[#E4DDD0] bg-white px-2.5 py-1 text-xs font-semibold text-[#171B2C] hover:border-primary/40 hover:text-primary disabled:opacity-45"
                    >
                      Run this case
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-end gap-2.5 px-4 pb-2 sm:px-0">
            <button
              type="button"
              className={primary}
              disabled={modelBusy || !draft.trim() || !!conflict}
              onClick={() => act("check")}
              data-testid="button-check"
            >
              {modelBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Check className="h-4 w-4" aria-hidden />
              )}
              {isPython ? "Check my attempt" : "Check my answer"}
              <kbd className="hidden rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none sm:inline-block">
                {modKey}⇧↵
              </kbd>
            </button>
            {plan.language === "python" && isPython && (
              <form
                className="flex min-w-0 flex-1 items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  act("run", { input: (runInput ?? "").trim() });
                }}
              >
                <label className="min-w-0 flex-1 text-xs text-muted-foreground">
                  Run on an input
                  <input
                    value={runInput ?? ""}
                    onChange={(e) => setRunInput(e.target.value)}
                    maxLength={300}
                    spellCheck={false}
                    placeholder="for example my_function([1, 2, 3])"
                    data-testid="input-run"
                    className="mt-0.5 block h-10 w-full min-w-0 rounded-lg border border-[#E4DDD0] bg-[#FAF8F3] px-3 font-mono text-sm text-foreground outline-none focus:border-primary focus:bg-white"
                  />
                </label>
                <button
                  type="submit"
                  className={quiet}
                  disabled={runPending || !draft.trim()}
                  data-testid="button-run"
                >
                  {runPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden />
                  )}
                  Run
                  <kbd className="hidden rounded bg-[#F4EFE5] px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-muted-foreground sm:inline-block">
                    {modKey}↵
                  </kbd>
                </button>
              </form>
            )}
          </div>
          <div className="space-y-2 px-4 pb-8 sm:px-0" aria-live="polite">
            {waiting
              .filter((o) => o.action === "run")
              .map((o) =>
                o.failed ? (
                  <p key={o.turnId} role="alert" className="ws-note text-warn">
                    {o.failed}{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => send(o)}
                    >
                      Run again
                    </button>
                  </p>
                ) : (
                  <p key={o.turnId} role="status" className="ws-note">
                    <Loader2
                      className="inline h-4 w-4 animate-spin"
                      aria-hidden
                    />{" "}
                    Running your code…
                  </p>
                ),
              )}
            {lastRun?.reply && !waiting.some((o) => o.action === "run") && (
              <div className="ws-result" data-testid="panel-run">
                <p className="ws-label">
                  Run result
                  {lastRun.fromEarlierDraft ? " · from your earlier draft" : ""}
                </p>
                <ReplyBody turn={lastRun} onWhy={() => undefined} />
              </div>
            )}
            {lastCheck?.reply?.assessment && (
              <p className="ws-note" data-testid="text-last-check">
                Last check{lastCheck.fromEarlierDraft ? " (earlier draft)" : ""}
                :{" "}
                {lastCheck.reply.assessment.basis === "executed" &&
                lastCheck.reply.assessment.total
                  ? `${lastCheck.reply.assessment.passed} of ${lastCheck.reply.assessment.total} checked inputs matched`
                  : "read by the tutor, not run"}
                .
                <button
                  type="button"
                  className="ml-2 underline lg:hidden"
                  onClick={() => switchView("tutor")}
                >
                  See the tutor's reply
                </button>
              </p>
            )}
            {unread && (
              <button
                type="button"
                className="ws-link lg:hidden"
                onClick={() => switchView("tutor")}
                data-testid="button-reply-ready"
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
                Reply ready
              </button>
            )}
          </div>
        </div>
      </section>

      <section
        id="ws-tutor"
        aria-label="Tutor"
        className={`ws-col ws-tutor ${view === "tutor" ? "" : "max-lg:hidden"}`}
      >
        <div className="flex items-center justify-between border-b border-[#E4DDD0] bg-white px-5 py-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              followUp
                ? "bg-[#E5F5EC] text-[#1F7A52]"
                : "bg-[#F2EBF7] text-[#5D2D7E]"
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />
            {followUp ? "Solo Check" : "Coaching"}
          </span>
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              className={
                !followUp
                  ? "border-b-2 border-primary pb-0.5 text-[#171B2C]"
                  : "text-muted-foreground"
              }
            >
              1. Repair
            </span>
            <span className="text-muted-foreground" aria-hidden>
              →
            </span>
            <span
              className={
                followUp
                  ? "border-b-2 border-[#1F7A52] pb-0.5 text-[#1F7A52]"
                  : "text-muted-foreground"
              }
            >
              2. Solo Transfer
            </span>
          </div>
        </div>
        <div ref={transcript} className="ws-transcript">
          {session.preferences.noCode && (
            <p
              className="mt-1 text-xs text-muted-foreground"
              data-testid="text-pref-nocode"
            >
              You asked for no code in replies. Say so if you change your mind.
            </p>
          )}
          {session.priorExposure.solutionSeen && (
            <p
              className="mt-1 text-xs text-muted-foreground"
              data-testid="text-prior-exposure"
            >
              You have opened the worked solution for this problem before; your
              record notes it.
            </p>
          )}
          {conversation.length === 0 &&
            waiting.every((o) => o.action === "run") && (
              <p
                className="mt-2 rounded-xl border border-dashed border-[#E4DDD0] bg-[#FAF8F3] px-4 py-3 text-sm text-muted-foreground"
                data-testid="text-no-help"
              >
                {followUp
                  ? "Solve this one on your own first. Your first check is recorded before any help."
                  : "Ask anything, or highlight a line in your code to ask about just that. Nothing is shown until you ask."}
              </p>
            )}
          <ol
            className="mt-3 space-y-5"
            aria-live="polite"
            data-testid="list-turns"
          >
            {conversation.map((t) => (
              <TurnItem
                key={t.id}
                turn={t}
                lineOf={lineOf}
                onLine={backToLine}
                onSnapshot={() => openSnapshot(t.id)}
                onRetry={() => retryTurn(t)}
                retryDisabled={modelBusy}
                onWhy={(index) => act("why", { stepIndex: index })}
              />
            ))}
            {waiting
              .filter((o) => o.action !== "run")
              .map((o) => (
                <li
                  key={o.turnId}
                  className="space-y-2"
                  data-testid="turn-sending"
                >
                  <Asked
                    action={o.action}
                    message={o.message}
                    selection={o.selection}
                  />
                  {o.failed ? (
                    <div role="alert" className="ws-note text-warn">
                      <p>{o.failed}</p>
                      <button
                        type="button"
                        className={`${quiet} mt-2`}
                        onClick={() => send(o)}
                        data-testid="button-resend"
                      >
                        <RotateCw className="h-4 w-4" aria-hidden />
                        Send again
                      </button>
                    </div>
                  ) : (
                    <p role="status" className="ws-note">
                      <Loader2
                        className="inline h-4 w-4 animate-spin"
                        aria-hidden
                      />{" "}
                      {o.action === "check"
                        ? "Running your code and reading it. Your draft is saved; keep working if you like."
                        : "Working on a reply. Your draft is saved; keep working if you like."}
                    </p>
                  )}
                </li>
              ))}
          </ol>
          {(solved || session.followUp.status !== "none") && (
            <div className="mt-5 space-y-3 rounded-xl border border-[#A8DFC4] border-l-4 border-l-[#1F7A52] bg-[#F4FBF7] p-4">
              {solved && (
                <div data-testid="panel-solved">
                  <p className="flex items-center gap-2 font-semibold text-success">
                    <Check className="h-4 w-4" aria-hidden />
                    {followUp
                      ? "That completes this problem."
                      : "You solved this one."}
                  </p>
                  <PostSolveReflection sessionId={session.id} />
                  <p className="mt-2 text-sm">
                    <Link
                      href="/record"
                      className="font-medium text-[#1F7A52] underline"
                      data-testid="link-record"
                    >
                      See what was recorded
                    </Link>
                  </p>
                </div>
              )}
              {session.followUp.status !== "none" && (
                <div data-testid="panel-follow-up">
                  {session.followUp.status === "started" &&
                  session.followUp.sessionId ? (
                    <Link
                      href={`/practice/${session.followUp.sessionId}`}
                      className={primary}
                      data-testid="link-follow-up"
                    >
                      Continue your new problem
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={primary}
                        disabled={follow.isPending}
                        onClick={() => follow.mutate()}
                        data-testid="button-follow-up"
                      >
                        {follow.isPending && (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        )}
                        {follow.isPending
                          ? "Preparing a new problem…"
                          : followUp
                            ? "Try another new problem"
                            : "Try a new problem"}
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </button>
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        Practice applying the same reasoning in a new context, with no hint connecting the problems.
                      </p>
                    </>
                  )}
                  {session.followUp.status === "unavailable" && (
                    <p
                      className="mt-2 text-sm text-warn"
                      data-testid="text-follow-up-unavailable"
                    >
                      {session.followUp.note} Your completed work is saved. Try again, or <Link href="/submit" className="font-semibold underline">bring another problem</Link>.
                    </p>
                  )}
                  {session.firstAttemptRecorded && followUp && (
                    <p
                      className="mt-2 text-xs text-muted-foreground"
                      data-testid="text-first-attempt"
                    >
                      Your first answer here is recorded as it was.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          {session.solutionProblemId && (
            <p className="mt-3 text-sm">
              <Link
                href={`/problems/${session.solutionProblemId}`}
                className="underline"
                data-testid="link-full-solution"
              >
                Open the full solution page and write your own explanation of it
              </Link>
            </p>
          )}
        </div>

        <form
          className="ws-composer"
          onSubmit={(e) => {
            e.preventDefault();
            ask("ask");
          }}
        >
          {notice && (
            <p
              role="alert"
              className="mb-2 text-sm text-warn"
              data-testid="text-practice-notice"
            >
              {notice}
            </p>
          )}
          {reference && (
            <p className="ws-ref mb-2" data-testid="chip-reference">
              <button
                type="button"
                className="min-w-0 truncate text-left"
                onClick={() => backToLine(reference.line)}
                title="Go back to this in your work"
              >
                {reference.line
                  ? `Line ${reference.line} `
                  : "From the problem "}
                <code>{clip(reference.text, 48)}</code>
              </button>
              <button
                type="button"
                aria-label="Remove this reference"
                onClick={() => setReference(null)}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}
          <label htmlFor="question" className="sr-only">
            Ask the tutor
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id="question"
              ref={composer}
              data-testid="input-question"
              value={message}
              maxLength={2000}
              rows={2}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  ask("ask");
                }
              }}
              placeholder={
                reference
                  ? "Ask about this, or say exactly what you want to know"
                  : "Ask a question. Say how much help you want."
              }
              className="min-h-[2.75rem] flex-1 resize-none rounded-lg border bg-card p-2.5 text-[0.95rem] outline-none focus:border-primary"
            />
            <button
              type="submit"
              className={primary}
              disabled={modelBusy || (!message.trim() && !reference)}
              data-testid="button-ask"
            >
              <Send className="h-4 w-4" aria-hidden />
              <span className="sr-only sm:not-sr-only">Ask</span>
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              className="rounded-full border border-[#E4DDD0] bg-[#F8F5EE] px-3 py-1 font-semibold text-foreground transition hover:border-primary/40 hover:text-primary disabled:opacity-45"
              disabled={modelBusy}
              onClick={() => ask("explain")}
              data-testid="button-explain"
            >
              {reference ? "Explain this" : "Explain the main idea"}
            </button>
            <button
              type="button"
              className="rounded-full border border-[#E4DDD0] bg-[#F8F5EE] px-3 py-1 font-semibold text-foreground transition hover:border-primary/40 hover:text-primary disabled:opacity-45"
              disabled={modelBusy}
              onClick={() => ask("hint")}
              data-testid="button-hint"
            >
              Give me a hint
            </button>
            {stepLabel && (
              <button
                type="button"
                className="rounded-full border border-[#E4DDD0] bg-[#F8F5EE] px-3 py-1 font-semibold text-foreground transition hover:border-primary/40 hover:text-primary"
                onClick={() => act("step")}
                data-testid="button-step"
              >
                {stepLabel}
              </button>
            )}
            {plan.stepsAvailable && session.steps.shown.length > 0 && (
              <button
                type="button"
                className="rounded-full border border-[#E4DDD0] bg-[#F8F5EE] px-3 py-1 font-semibold text-foreground transition hover:border-primary/40 hover:text-primary"
                onClick={() => act("all_steps")}
                data-testid="button-all-steps"
              >
                Show all remaining steps
              </button>
            )}
          </div>
          <p
            className="mt-2 text-[11px] text-muted-foreground/75"
            data-testid="text-runtime"
          >
            {!session.runtime.ai
              ? "Model not configured"
              : session.runtime.model?.startsWith("harness-fixture")
                ? "Scripted demo replies, not a live model"
                : `Assistant runtime: ${session.runtime.model}`}
          </p>
        </form>
      </section>

      {snapshot && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-foreground/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="snapshot-h"
          data-testid="dialog-snapshot"
        >
          <div className="max-h-[85dvh] w-full max-w-2xl overflow-auto rounded-xl border bg-card p-5">
            <h2 id="snapshot-h" className="font-semibold">
              Your draft when you asked
            </h2>
            <p className="text-xs text-muted-foreground">
              Read-only. Your current draft is unchanged.
            </p>
            <pre className="math-code mt-3 rounded-lg bg-secondary p-3">
              {snapshot.draft
                .split("\n")
                .map((l, i) => `${String(i + 1).padStart(2, " ")}  ${l}`)
                .join("\n") || "(empty)"}
            </pre>
            <button
              type="button"
              className={`${primary} mt-4`}
              autoFocus
              onClick={() => {
                setSnapshot(null);
                backToLine(null);
              }}
              data-testid="button-close-snapshot"
            >
              <Pencil className="h-4 w-4" aria-hidden />
              Back to my current draft
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PostSolveReflection({ sessionId }: { sessionId: string }) {
  const storageKey = `explainit:reflection:${sessionId}`;
  const [text, setText] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? ""; } catch { return ""; }
  });
  const [saved, setSaved] = useState(() => {
    try { return !!(localStorage.getItem(storageKey) ?? "").trim(); } catch { return false; }
  });
  useEffect(() => {
    try {
      const existing = localStorage.getItem(storageKey) ?? "";
      setText(existing);
      setSaved(!!existing.trim());
    } catch {
      setText("");
      setSaved(false);
    }
  }, [storageKey]);
  return (
    <details className="mt-2 text-sm" data-testid="details-reflection">
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
        {saved ? "Saved reflection note (optional)" : "Optional: note what made your fix work"}
      </summary>
      <form
        className="mt-2 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          try { localStorage.setItem(storageKey, text.trim()); } catch { /* ignore */ }
          setSaved(!!text.trim());
        }}
      >
        <label htmlFor={`reflection-${sessionId}`} className="block text-xs text-muted-foreground">
          Which decision made your fix work, or which part felt like your own discovery? Kept privately on this device.
        </label>
        <textarea
          id={`reflection-${sessionId}`}
          value={text}
          onChange={(e) => { setText(e.target.value); setSaved(false); }}
          rows={2}
          maxLength={600}
          placeholder="For example: starting from nums[0] instead of 0 keeps the value grounded in the input."
          data-testid="input-reflection"
          className="w-full rounded-lg border bg-card p-2 text-xs outline-none focus:border-primary"
        />
        <div className="flex items-center gap-2">
          <button type="submit" className={quiet} data-testid="button-save-reflection">
            {saved ? "Saved" : "Save note"}
          </button>
        </div>
      </form>
    </details>
  );
}

function PlanStatus({
  session,
  onRetry,
  retrying,
  clarification,
  setClarification,
  onClarify,
  clarifying,
}: {
  session: TutorSession;
  onRetry: () => void;
  retrying: boolean;
  clarification: string;
  setClarification: (v: string) => void;
  onClarify: () => void;
  clarifying: boolean;
}) {
  const { plan } = session;
  if (plan.status === "ready" && !plan.note) return null;
  if (plan.status === "preparing")
    return (
      <p role="status" className="ws-note mt-2" data-testid="plan-preparing">
        <Loader2 className="inline h-3.5 w-3.5 animate-spin" aria-hidden />{" "}
        {plan.note}
      </p>
    );
  return (
    <div
      className={`ws-note mt-2 ${plan.status === "ready" ? "" : "text-warn"}`}
      data-testid={`plan-${plan.status}`}
    >
      <p>
        {plan.status !== "ready" && (
          <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />
        )}
        {plan.note}
      </p>
      {plan.status === "needs_clarification" && plan.question && (
        <form
          className="mt-2 flex flex-wrap items-end gap-2 text-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            if (clarification.trim()) onClarify();
          }}
        >
          <label className="min-w-0 flex-1 text-sm font-medium">
            {plan.question}
            <input
              value={clarification}
              onChange={(e) => setClarification(e.target.value)}
              maxLength={600}
              className="mt-1 block h-10 w-full rounded-lg border bg-card px-3 text-sm outline-none focus:border-primary"
              data-testid="input-clarification"
            />
          </label>
          <button
            type="submit"
            className={quiet}
            disabled={clarifying || !clarification.trim()}
            data-testid="button-clarify"
          >
            {clarifying && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            )}
            Answer
          </button>
        </form>
      )}
      {plan.retryable && (
        <button
          type="button"
          className={`${quiet} mt-2 text-foreground`}
          disabled={retrying}
          onClick={onRetry}
          data-testid="button-prepare"
        >
          {retrying ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <RotateCw className="h-4 w-4" aria-hidden />
          )}
          Try preparing again
        </button>
      )}
    </div>
  );
}

// A retry that the app's own request limit would refuse again is held until the stated wait has passed.
function RetryButton({ turn, disabled, onRetry }: { turn: TutorTurn; disabled: boolean; onRetry: () => void }) {
  const until = turn.retryAfter && /^\d+$/.test(turn.retryAfter) ? new Date(turn.createdAt).getTime() + (Number(turn.retryAfter) + 2) * 1000 : 0;
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((until - Date.now()) / 1000)));
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 1000);
    return () => window.clearTimeout(timer);
  }, [left, until]);
  return (
    <button type="button" className={`${quiet} mt-2 text-foreground`} disabled={disabled || left > 0} onClick={onRetry} data-testid="button-retry-turn">
      <RotateCw className="h-4 w-4" aria-hidden />{left > 0 ? `Retry in ${left} s` : turn.action === "check" ? "Retry the check" : "Retry this question"}
    </button>
  );
}

function Asked({
  action,
  message,
  selection,
  onLine,
}: {
  action: TutorTurnInputAction;
  message: string;
  selection: TutorSelection | null;
  onLine?: () => void;
}) {
  return (
    <div className="flex flex-col items-end gap-1">
      {selection && (
        <button
          type="button"
          className="ws-ref max-w-full"
          onClick={onLine}
          disabled={!onLine}
        >
          <span className="truncate">
            {selection.line ? `Line ${selection.line} ` : "From the problem "}
            <code>{clip(selection.text, 48)}</code>
          </span>
          {onLine && (
            <CornerLeftUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
          )}
        </button>
      )}
      <p className="ws-asked">
        <span className="sr-only">You: </span>
        {message || ACTION_LABEL[action]}
      </p>
    </div>
  );
}

function TurnItem({
  turn,
  lineOf,
  onLine,
  onSnapshot,
  onRetry,
  retryDisabled,
  onWhy,
}: {
  turn: TutorTurn;
  lineOf: (quote: string | null | undefined) => number | null;
  onLine: (line: number | null) => void;
  onSnapshot: () => void;
  onRetry: () => void;
  retryDisabled: boolean;
  onWhy: (index: number) => void;
}) {
  if (turn.kind === "version")
    return (
      <li className="ws-note" data-testid="turn-version">
        {turn.reply?.text}
      </li>
    );
  const selectionLine =
    turn.selection?.source === "draft" ? lineOf(turn.selection.text) : null;
  const quoteLine = lineOf(turn.reply?.quote);
  const moved =
    (turn.selection?.source === "draft" && selectionLine === null) ||
    (!!turn.reply?.quote &&
      quoteLine === null &&
      turn.reply.kind !== "explain") ||
    turn.fromEarlierDraft;
  return (
    <li
      className="space-y-2 scroll-mt-24"
      id={`turn-${turn.id}`}
      ref={(el) => {
        if (el && window.location.hash === `#turn-${turn.id}`) el.scrollIntoView();
      }}
      data-testid={`turn-${turn.action}`}
      data-status={turn.status}
    >
      <Asked
        action={turn.action}
        message={turn.message}
        selection={turn.selection}
        onLine={
          turn.selection
            ? () =>
                turn.selection!.source === "problem"
                  ? onLine(null)
                  : selectionLine
                    ? onLine(selectionLine)
                    : onSnapshot()
            : undefined
        }
      />
      {turn.status === "pending" && (
        <p role="status" className="ws-note">
          <Loader2 className="inline h-4 w-4 animate-spin" aria-hidden />{" "}
          Working on a reply. Your draft is saved; keep working if you like.
        </p>
      )}
      {turn.status === "superseded" && (
        <p className="ws-note">
          A reply arrived for an earlier version of your attempt, so it was not
          shown.
        </p>
      )}
      {(turn.status === "retryable" || turn.status === "failed") && (
        <div
          role="alert"
          className="ws-note text-warn"
          data-testid="turn-failed"
        >
          <p>
            <AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden />
            {turn.notice ??
              "No reply was delivered for this request. Nothing was counted as help."}
          </p>
          {turn.status === "retryable" && <RetryButton turn={turn} disabled={retryDisabled} onRetry={onRetry} />}
        </div>
      )}
      {turn.reply && (
        <article
          className="rounded-xl border border-[#E4DDD0] bg-[#FEFDFB] p-3.5 shadow-2xs"
          data-testid={`reply-${turn.reply.kind}`}
        >
          {moved && turn.hasSnapshot && (
            <p
              className="mb-1 text-xs text-muted-foreground"
              data-testid="text-earlier-draft"
            >
              From your earlier draft.{" "}
              <button
                type="button"
                className="underline"
                onClick={onSnapshot}
                data-testid="button-view-snapshot"
              >
                View that draft
              </button>
            </p>
          )}
          {turn.reply.quote && quoteLine && turn.reply.quote !== turn.selection?.text && (
            <button
              type="button"
              className="ws-ref mb-1.5"
              onClick={() => onLine(quoteLine)}
              data-testid="button-reply-line"
            >
              <span className="truncate">
                Line {quoteLine} <code>{clip(turn.reply.quote, 48)}</code>
              </span>
              <CornerLeftUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </button>
          )}
          <ReplyBody turn={turn} onWhy={onWhy} />
          {turn.reply.basis === "prepared" && turn.reply.notice && (turn.action === "explain" || turn.action === "hint") && !moved && (
            <button type="button" className={`${quiet} mt-2 text-primary`} disabled={retryDisabled} onClick={onRetry}>Retry my question</button>
          )}
        </article>
      )}
    </li>
  );
}
