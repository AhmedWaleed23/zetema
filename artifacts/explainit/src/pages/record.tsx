import { Link } from "wouter";
import { useGetLearningRecord, getGetLearningRecordQueryKey } from "@workspace/api-client-react";
import { ArrowRight, Lock, NotebookPen } from "lucide-react";
import { formatDate } from "@/lib/explain";

export default function RecordPage() {
  const { data, isLoading, isError, refetch } = useGetLearningRecord({ query: { queryKey: getGetLearningRecordQueryKey(), refetchOnMount: "always" } });
  return (
    <div className="space-y-6">
      <header className="rise">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">My practice record</p>
        <h1 className="font-display mt-1 text-4xl font-extrabold">What you did, and with what help</h1>
        <p className="mt-2 flex items-center gap-1.5 text-muted-foreground"><Lock className="h-4 w-4" aria-hidden />Only you can see this. Practice never posts, votes or earns XP.</p>
      </header>
      {isLoading ? <div className="space-y-3" role="status" aria-label="Loading record">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />)}</div>
        : isError ? (
          <div role="alert" className="rounded-3xl border bg-card p-8 text-center"><p className="font-semibold">Could not load your record.</p>
            <button type="button" onClick={() => refetch()} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Try again</button></div>
        ) : !data?.entries.length ? (
          <div className="paper-dots rounded-3xl border border-dashed p-12 text-center" data-testid="record-empty">
            <NotebookPen className="mx-auto h-8 w-8 text-primary" aria-hidden />
            <p className="font-display mt-3 text-xl font-bold">No practice yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Choose a problem and work on it with the tutor.</p>
            <Link href="/explore" className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Browse problems</Link>
          </div>
        ) : (
          <>
            <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground" data-testid="record-note">{data.note}</p>
            <ul className="space-y-3">
              {data.entries.map((e) => (
                <li key={e.sessionId} className="rounded-3xl border bg-card p-5" data-testid={`record-entry-${e.kind}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold">{e.task}</h2>
                    <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold">{e.kind === "followup" ? "Follow-up problem" : "Original problem"}</span>
                    <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium">{e.status === "completed" ? "Completed" : "In progress"}</span>
                    {e.attempt > 1 && <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium">Attempt {e.attempt}</span>}
                  </div>
                  {e.observation && <p className="mt-2 text-[0.95rem]" data-testid="record-observation">{e.observation}.</p>}
                  {!e.withheld && <p className="mt-2 text-sm text-muted-foreground" data-testid="record-help">{e.kind === "followup" ? "Help shown by this app before the first attempt" : "Help shown by this app"}: {e.help.length ? e.help.join("; ") : "none"}.</p>}
                  {e.notes.map((n) => <p key={n} className="mt-1 text-sm text-muted-foreground">{n}</p>)}
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{formatDate(e.startedAt)}</span>
                    <Link href={`/practice/${e.sessionId}`} className="inline-flex items-center gap-1 font-semibold text-primary">Open<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
    </div>
  );
}
