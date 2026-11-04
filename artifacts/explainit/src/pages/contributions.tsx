import { Link } from "wouter";
import { useGetContributions, getGetContributionsQueryKey } from "@workspace/api-client-react";
import { ArrowRight, PenLine } from "lucide-react";
import { StatePill } from "@/components/state-pill";
import { failureText, formatDate } from "@/lib/explain";
import { MathContent } from "@/components/math-content";

export default function Contributions() {
  const { data, isLoading, isError, refetch } = useGetContributions({ query: { queryKey: getGetContributionsQueryKey() } });
  return (
    <div className="space-y-6">
      <header className="rise">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">My contributions</p>
        <h1 className="font-display mt-1 text-4xl font-extrabold">Your explanations</h1>
        <p className="mt-2 text-muted-foreground">Drafts and feedback are private. Only what you explicitly publish is shared.</p>
      </header>
      {isLoading ? <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />)}</div>
        : isError ? (
          <div role="alert" className="rounded-3xl border bg-card p-8 text-center"><p className="font-semibold">Could not load your contributions.</p>
            <button type="button" onClick={() => refetch()} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry">Try again</button></div>
        ) : !data?.length ? (
          <div className="paper-dots rounded-3xl border border-dashed p-12 text-center">
            <PenLine className="mx-auto h-8 w-8 text-primary" aria-hidden />
            <p className="font-display mt-3 text-xl font-bold">Nothing written yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Pick a checked solution and explain it in your own words.</p>
            <Link href="/explore" className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="link-explore">Browse problems</Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {data.map((e) => (
              <li key={e.id}>
                <Link href={`/problems/${e.problemId}`} data-testid={`card-contribution-${e.id}`} className="group flex items-center gap-4 rounded-3xl border bg-card p-5 hover:border-primary/40">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-lg font-bold">{e.problemTitle}</h2><StatePill state={e.state} /></div>
                    <MathContent className="mt-1 line-clamp-2 text-sm text-muted-foreground">{e.content}</MathContent>
                    {e.state === "review_unavailable" && <p className="mt-2 rounded-xl border border-warn bg-warn-soft px-3 py-2 text-xs text-warn" data-testid={`text-failure-${e.id}`}>No assessment made. {failureText(e.failure) ?? "The reviewer could not run."} Draft kept; retry from the problem page.</p>}
                    {e.underReview && <p className="mt-2 text-xs font-semibold text-warn">Under review</p>}
                    <p className="mt-2 text-xs text-muted-foreground">Revision {e.revision} · {formatDate(e.updatedAt)}{e.review && e.state !== "review_unavailable" ? ` · AI review ${e.review.combined}/100` : ""}{e.state === "published" ? ` · ${e.helpfulCount ?? 0} helpful` : ""}</p>
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
