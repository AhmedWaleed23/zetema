import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useGetLearningRecord, getGetLearningRecordQueryKey, disputeLearningRecord } from "@workspace/api-client-react";
import { ArrowRight, Lock } from "lucide-react";
import { errMessage, formatDate } from "@/lib/explain";

const OBSERVATION_LABEL = {
  unconfirmed: "Open question",
  observed: "Observed on this attempt",
  recognized: "You found it",
  general: "Why this problem",
  alternative: "Different valid route",
  unaided: "Before any help",
  disputed: "You disagreed",
} as const;

export default function RecordPage() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useGetLearningRecord({ query: { queryKey: getGetLearningRecordQueryKey(), refetchOnMount: "always" } });
  const [disputing, setDisputing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const dispute = useMutation({
    mutationFn: (id: string) => disputeLearningRecord(id, { note: note.trim() }),
    onSuccess: (record) => { qc.setQueryData(getGetLearningRecordQueryKey(), record); setDisputing(null); setNote(""); },
  });
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="font-display text-3xl font-extrabold">My practice</h1>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><Lock className="h-4 w-4" aria-hidden />Only you can see this. Practice never posts, votes or earns XP.</p>
      </header>
      {isLoading ? <div className="space-y-3" role="status" aria-label="Loading record">{[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-muted" />)}</div>
        : isError ? (
          <div role="alert" className="rounded-xl border bg-card p-8 text-center"><p className="font-semibold">Could not load your record.</p>
            <button type="button" onClick={() => refetch()} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Try again</button></div>
        ) : !data?.entries.length ? (
          <div className="border-t pt-6" data-testid="record-empty">
            <p className="font-semibold">No practice yet.</p>
            <p className="mt-1 text-sm text-muted-foreground"><Link href="/submit" className="font-semibold text-primary underline">Bring a problem</Link> or <Link href="/explore" className="font-semibold text-primary underline">browse the library</Link>.</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground" data-testid="record-note">{data.note}</p>
            {data.patterns.length > 0 && (
              <section aria-labelledby="patterns-h" className="border-t pt-4" data-testid="record-patterns">
                <h2 id="patterns-h" className="text-sm font-semibold">Across several problems</h2>
                <div className="mt-3 space-y-3">{data.patterns.map((p) => (
                  <details key={p.statement} className="rounded-xl border bg-card px-4 py-3">
                    <summary className="cursor-pointer text-sm font-semibold">{p.statement}</summary>
                    <ol className="mt-4 space-y-3 border-l-2 border-primary/30 pl-4">
                      {data.entries.filter((e) => p.sessionIds.includes(e.sessionId)).slice().reverse().map((e) => (
                        <li key={e.sessionId}>
                          <p className="text-xs text-muted-foreground">{formatDate(e.startedAt)}</p>
                          <Link href={"/practice/" + e.sessionId} className="text-sm font-semibold text-primary underline">{e.task}</Link>
                          {e.firstAttempt && <p className="text-sm">First check {e.firstAttempt.unaided ? "before help" : "after help"} · {e.firstAttempt.result}</p>}
                        </li>
                      ))}
                    </ol>
                  </details>
                ))}</div>
              </section>
            )}
            <ul className="divide-y border-t">
              {data.entries.map((e) => (
                <li key={e.sessionId} className="py-5" data-testid={`record-entry-${e.kind}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="font-display text-lg font-bold">{e.task}</h2>
                    <p className="text-xs text-muted-foreground">{e.kind === "followup" ? "New problem after an earlier one" : "Your problem"} · {e.status === "completed" ? "completed" : "in progress"}{e.attempt > 1 ? ` · attempt ${e.attempt}` : ""} · {formatDate(e.startedAt)}</p>
                  </div>
                  {e.observation && <p className="mt-2 text-[0.95rem]" data-testid="record-observation">{e.observation}.</p>}
                  <p className="mt-1.5 text-sm text-muted-foreground" data-testid="record-help">Help shown by this app: {e.help.length ? e.help.join("; ") : "none"}.{e.attempts > 0 ? ` Checked attempts: ${e.attempts}.` : ""}</p>
                  {e.observations.length > 0 && (
                    <ul className="mt-2 space-y-1.5" data-testid="record-observations">
                      {e.observations.map((o) => (
                        <li key={o.kind + o.text} className="rounded-lg border bg-card px-3 py-2 text-sm" data-testid={`record-${o.kind}`}>
                          <span className="mr-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{OBSERVATION_LABEL[o.kind]}</span>
                          {o.text}
                          {o.turnId && <> <Link href={`/practice/${e.sessionId}#turn-${o.turnId}`} className="font-semibold text-primary underline">See where this comes from</Link></>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {e.notes.map((n) => <p key={n} className="mt-1 text-sm text-muted-foreground">{n}</p>)}
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                    <Link href={`/practice/${e.sessionId}`} className="inline-flex items-center gap-1 font-semibold text-primary" data-testid="link-record-open">{e.status === "completed" ? "Open the work behind this" : "Resume"}<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
                    {e.observation && disputing !== e.sessionId && <button type="button" className="text-muted-foreground underline" onClick={() => { setDisputing(e.sessionId); setNote(""); dispute.reset(); }} data-testid="button-dispute">This is not right</button>}
                  </div>
                  {disputing === e.sessionId && (
                    <form className="mt-3 space-y-2" onSubmit={(ev) => { ev.preventDefault(); dispute.mutate(e.sessionId); }}>
                      <label htmlFor={`dispute-${e.sessionId}`} className="text-sm font-medium">What is wrong with this entry?</label>
                      <textarea id={`dispute-${e.sessionId}`} value={note} onChange={(ev) => setNote(ev.target.value)} rows={2} maxLength={500} className="w-full rounded-lg border bg-card p-2.5 text-sm outline-none focus:border-primary" data-testid="input-dispute" />
                      <p className="text-xs text-muted-foreground">Your note is kept beside the entry, and your saved work is run again against the checked inputs.</p>
                      {dispute.isError && <p role="alert" className="text-sm text-warn">{errMessage(dispute.error, "Could not record that.")}</p>}
                      <div className="flex gap-2"><button type="submit" disabled={dispute.isPending || note.trim().length < 3} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50" data-testid="button-dispute-send">{dispute.isPending ? "Rechecking…" : "Record and recheck"}</button>
                        <button type="button" className="rounded-lg border px-4 py-2 text-sm font-semibold" onClick={() => setDisputing(null)}>Cancel</button></div>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
    </div>
  );
}
