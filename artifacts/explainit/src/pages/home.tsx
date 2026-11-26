import { Link } from "wouter";
import { useGetLearningRecord, getGetLearningRecordQueryKey } from "@workspace/api-client-react";
import { ArrowRight, Plus } from "lucide-react";
import { formatDate } from "@/lib/explain";

// Signed-in home: bring a problem, or pick up the most recent unfinished one.
export default function HomePage() {
  const { data, isLoading } = useGetLearningRecord({ query: { queryKey: getGetLearningRecordQueryKey(), refetchOnMount: "always" } });
  const unfinished = (data?.entries ?? []).filter((e) => e.status === "in_progress").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const resume = unfinished[0];
  return (
    <div className="mx-auto max-w-2xl space-y-10 py-4">
      <section aria-labelledby="new-h">
        <h1 id="new-h" className="font-display text-3xl font-extrabold sm:text-4xl">What are you working on?</h1>
        <p className="mt-2 text-muted-foreground">Bring a problem from class as a photo, a PDF or pasted text. You get a workspace to write in and a tutor that answers what you ask.</p>
        <Link href="/submit" data-testid="link-new-problem" className="mt-5 inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-5 text-base font-semibold text-primary-foreground hover:opacity-90"><Plus className="h-5 w-5" aria-hidden />New problem</Link>
      </section>

      {!isLoading && resume && (
        <section aria-labelledby="resume-h" className="border-t pt-6" data-testid="panel-resume">
          <h2 id="resume-h" className="text-sm font-semibold text-muted-foreground">Pick up where you left off</h2>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0"><p className="truncate font-display text-xl font-bold">{resume.task}</p><p className="text-sm text-muted-foreground">Last worked on {formatDate(resume.updatedAt)}</p></div>
            <Link href={`/practice/${resume.sessionId}`} data-testid="link-resume" className="inline-flex h-10 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-semibold hover:bg-secondary">Resume<ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          {unfinished.length > 1 && <p className="mt-2 text-sm"><Link href="/record" className="underline">{unfinished.length - 1} more unfinished in My practice</Link></p>}
        </section>
      )}

      <section aria-labelledby="library-h" className="border-t pt-6">
        <h2 id="library-h" className="text-sm font-semibold text-muted-foreground">No problem at hand?</h2>
        <p className="mt-2"><Link href="/explore" className="font-semibold text-primary underline" data-testid="link-library">Browse the library</Link> for a problem to practise, or to read a worked solution and explain it in your own words.</p>
      </section>
    </div>
  );
}
