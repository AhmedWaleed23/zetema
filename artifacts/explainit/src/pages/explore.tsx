import { useMemo, useState } from "react";
import { MathContent } from "@/components/math-content";
import { Link } from "wouter";
import { useListProblems, getListProblemsQueryKey } from "@workspace/api-client-react";
import { ArrowRight, PencilLine, Search, Users } from "lucide-react";
import { CheckedBadge } from "@/components/solution-view";
import { AiStatusNote } from "@/components/ai-status";

type Subject = "all" | "maths" | "programming";

export default function Explore() {
  const { data, isLoading, isError, refetch } = useListProblems({ query: { queryKey: getListProblemsQueryKey(), refetchInterval: 60_000 } });
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState<Subject>("all");
  const [tag, setTag] = useState<string | null>(null);

  const tags = useMemo(() => Array.from(new Set((data ?? []).flatMap((p) => p.tags))).sort(), [data]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter((p) =>
      (subject === "all" || p.subject === subject) &&
      (!tag || p.tags.includes(tag)) &&
      (!s || p.title.toLowerCase().includes(s) || p.text.toLowerCase().includes(s) || p.tags.some((t) => t.includes(s))));
  }, [data, q, subject, tag]);

  return (
    <div className="practice-library space-y-8">
      <header className="library-banner rise grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-primary">Explore</p>
          <h1 className="font-display mt-1 text-4xl font-extrabold md:text-5xl">Pick a problem. Work on it your way.</h1>
          <p className="mt-2 max-w-xl text-muted-foreground">Practise a problem with the tutor before seeing any answer, or open its worked solution and explain the whole reasoning in your own words.</p>
        </div>
        <AiStatusNote compact />
      </header>

      <div className="space-y-3 rounded-3xl border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Search problems</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input data-testid="input-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, text or concepts"
              className="h-11 w-full rounded-full border bg-background pl-10 pr-4 text-sm outline-none focus:border-primary" />
          </label>
          <div role="radiogroup" aria-label="Subject" className="flex rounded-full border bg-background p-1">
            {(["all", "maths", "programming"] as Subject[]).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={subject === s} onClick={() => setSubject(s)} data-testid={`button-subject-${s}`}
                className={`rounded-full px-4 py-1.5 text-sm font-medium capitalize ${subject === s ? "bg-primary text-primary-foreground" : "hover:bg-secondary"}`}>{s}</button>
            ))}
          </div>
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Filter by concept">
            {tags.map((t) => (
              <button key={t} type="button" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)} data-testid={`button-tag-${t}`}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${tag === t ? "border-primary bg-accent text-accent-foreground" : "bg-background hover:bg-secondary"}`}>#{t}</button>
            ))}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-48 animate-pulse rounded-3xl bg-muted" />)}</div>
      ) : isError ? (
        <div role="alert" className="rounded-3xl border bg-card p-8 text-center">
          <p className="font-semibold">Could not load problems.</p>
          <button type="button" onClick={() => refetch()} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry">Try again</button>
        </div>
      ) : list.length === 0 ? (
        <div className="paper-dots rounded-3xl border border-dashed p-10 text-center">
          <p className="font-display text-xl font-bold">{data?.length ? "Nothing matches those filters." : "No problems yet."}</p>
          {data?.length ? <button type="button" onClick={() => { setQ(""); setTag(null); setSubject("all"); }} className="mt-3 text-sm font-semibold text-primary underline" data-testid="button-clear-filters">Clear filters</button> : null}
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((p, i) => (
            <li key={p.id} className="rise" style={{ animationDelay: `${i * 50}ms` }}>
              <article data-subject={p.subject} data-testid={`card-problem-${p.id}`} className="flex h-full flex-col rounded-3xl border bg-card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold capitalize">{p.subject}</span>
                  <CheckedBadge checked={p.checked} />
                </div>
                <h2 className="font-display mt-3 text-xl font-bold">{p.title}</h2>
                <MathContent className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{p.text}</MathContent>
                <div className="mt-3 flex flex-wrap gap-1">{p.tags.map((t) => <span key={t} className="text-xs text-primary">#{t}</span>)}</div>
                <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground"><Users className="h-4 w-4" aria-hidden />{p.publishedCount === 0 ? "No published explanations yet" : `${p.publishedCount} published`}</p>
                <div className="mt-auto flex flex-wrap gap-2 pt-4 text-sm">
                  <Link href={`/practice/problem/${p.id}`} data-testid={`link-practice-${p.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground hover:opacity-90"><PencilLine className="h-4 w-4" aria-hidden />Practise first</Link>
                  <Link href={`/problems/${p.id}`} data-testid={`link-explain-${p.id}`} className="inline-flex items-center gap-1 rounded-full border px-4 py-2 font-semibold text-primary hover:bg-accent">See the solution and explain it <ArrowRight className="h-4 w-4" aria-hidden /></Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
