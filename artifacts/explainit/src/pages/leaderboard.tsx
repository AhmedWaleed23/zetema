import { Link } from "wouter";
import {
  useGetRewards, getGetRewardsQueryKey, useGetLeaderboard, getGetLeaderboardQueryKey, useGetDiagnostics, getGetDiagnosticsQueryKey, type Rewards,
} from "@workspace/api-client-react";
import { Award, Gauge, Medal, Trophy } from "lucide-react";

function Retry({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-3xl border bg-card p-6 text-center text-sm">
      <p className="font-semibold">{text}</p>
      <button type="button" onClick={onRetry} className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="button-retry">Try again</button>
    </div>
  );
}

function MyCard() {
  const { data, isLoading, isError, refetch } = useGetRewards({ query: { queryKey: getGetRewardsQueryKey() } });
  if (isLoading) return <div className="h-64 animate-pulse rounded-3xl bg-muted" />;
  if (isError || !data) return <Retry text="Could not load your rewards." onRetry={() => refetch()} />;
  const pct = Math.max(0, Math.min(100, data.progress));
  return (
    <section aria-labelledby="me-h" className="rise rounded-3xl border-2 border-primary/25 bg-card p-6" data-testid="panel-my-rewards">
      <p className="text-xs font-semibold uppercase tracking-wider text-primary">Your standing</p>
      <h2 id="me-h" className="font-display mt-1 text-2xl font-extrabold">{data.name}</h2>
      <div className="mt-4 flex items-end gap-4">
        <div><div className="font-display text-5xl font-extrabold leading-none" data-testid="text-my-xp">{data.xp}</div><div className="mt-1 text-xs text-muted-foreground">total XP</div></div>
        <div className="rounded-2xl bg-accent px-3 py-2 text-accent-foreground"><div className="text-xs">Level</div><div className="font-mono text-2xl font-semibold" data-testid="text-my-level">{data.level}</div></div>
      </div>
      <div className="mt-5">
        <div className="flex justify-between text-xs text-muted-foreground"><span>Progress to level {data.level + 1}</span><span className="font-mono">{pct}%</span></div>
        <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Level progress">
          <div className="h-full origin-left rounded-full bg-primary transition-transform duration-700" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-secondary/70 p-3"><dt className="text-xs text-muted-foreground">From publishing</dt><dd className="font-mono text-lg font-semibold">{data.publicationXp} XP</dd></div>
        <div className="rounded-2xl bg-secondary/70 p-3"><dt className="text-xs text-muted-foreground">From helpful votes</dt><dd className="font-mono text-lg font-semibold">{data.voteXp} XP</dd></div>
      </dl>
      <div className="mt-5">
        <h3 className="text-sm font-semibold">Badges</h3>
        {data.badges.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No badges yet. Publish an explanation that passes review to start.</p> : (
          <ul className="mt-2 flex flex-wrap gap-2">{data.badges.map((b) => <li key={b} className="inline-flex items-center gap-1 rounded-full border border-success bg-success-soft px-3 py-1 text-xs font-semibold text-success"><Award className="h-3.5 w-3.5" aria-hidden />{b}</li>)}</ul>
        )}
      </div>
      <p className="mt-5 text-xs text-muted-foreground">XP comes only from published explanations and helpful votes by other accounts. Example contributions never earn XP.</p>
    </section>
  );
}

function Row({ r, rank, me }: { r: Rewards; rank: number; me: boolean }) {
  return (
    <li className={`grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 rounded-2xl border p-3 sm:grid-cols-[2.5rem_1fr_6rem_6rem] ${me ? "border-primary/40 bg-accent/60" : "bg-card"}`} data-testid={`row-leader-${r.id}`}>
      <span className={`flex h-9 w-9 items-center justify-center rounded-full font-mono text-sm font-semibold ${rank <= 3 ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{rank}</span>
      <div className="min-w-0">
        <p className="truncate font-semibold">{r.name}{me && <span className="ml-2 text-xs text-primary">you</span>}</p>
        <p className="text-xs text-muted-foreground">Level {r.level} · {r.badges.length} {r.badges.length === 1 ? "badge" : "badges"}</p>
      </div>
      <span className="hidden text-right text-xs text-muted-foreground sm:block">{r.publicationXp} pub · {r.voteXp} votes</span>
      <span className="text-right font-mono font-semibold">{r.xp} XP</span>
    </li>
  );
}

function Board() {
  const { data, isLoading, isError, refetch } = useGetLeaderboard({ query: { queryKey: getGetLeaderboardQueryKey() } });
  const me = useGetRewards({ query: { queryKey: getGetRewardsQueryKey() } }).data;
  if (isLoading) return <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />)}</div>;
  if (isError || !data) return <Retry text="Could not load the leaderboard." onRetry={() => refetch()} />;
  if (data.length === 0) return (
    <div className="paper-dots rounded-3xl border border-dashed p-10 text-center">
      <Medal className="mx-auto h-8 w-8 text-primary" aria-hidden />
      <p className="font-display mt-3 text-xl font-bold">No one has earned XP yet</p>
      <p className="mt-1 text-sm text-muted-foreground">The board fills only with real activity. Publish a reviewed explanation to appear here.</p>
      <Link href="/explore" className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="link-explore">Find a problem</Link>
    </div>
  );
  return <ol className="space-y-2" aria-label="Leaderboard">{data.map((r, i) => <Row key={r.id} r={r} rank={i + 1} me={r.id === me?.id} />)}</ol>;
}

function OwnerDiagnostics() {
  const { data, isSuccess } = useGetDiagnostics({ query: { queryKey: getGetDiagnosticsQueryKey(), retry: false } });
  if (!isSuccess || !data) return null;
  return (
    <section aria-labelledby="diag-h" className="rounded-3xl border border-dashed bg-card p-5" data-testid="panel-diagnostics">
      <h2 id="diag-h" className="font-display flex items-center gap-2 text-lg font-bold"><Gauge className="h-5 w-5 text-primary" aria-hidden />Owner diagnostics</h2>
      <p className="mt-1 text-xs text-muted-foreground">{data.costNote}</p>
      {data.groups.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No AI usage recorded yet.</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground"><tr>{["Kind", "Model", "Status", "Class", "Requests", "Cache hits", "Tokens", "Reasoning"].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="font-mono text-xs">
              {data.groups.map((g, i) => (
                <tr key={i} className="border-t">
                  <td className="py-2 pr-3">{g.kind}</td><td className="pr-3">{g.model}</td><td className="pr-3">{g.status}</td><td className="pr-3">{g.classification}</td>
                  <td className="pr-3">{g.requests}</td><td className="pr-3">{g.cacheHits}</td><td className="pr-3">{g.totalTokens ?? "n/a"}</td><td className="pr-3">{g.reasoningTokens ?? "n/a"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function LeaderboardPage() {
  return (
    <div className="space-y-8">
      <header className="rise">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">Leaderboard</p>
        <h1 className="font-display mt-1 flex items-center gap-3 text-4xl font-extrabold"><Trophy className="h-8 w-8 text-primary" aria-hidden />Clear thinkers, ranked</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">Real XP from published explanations and helpful votes. No placeholder learners, no invented points.</p>
      </header>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-24 lg:self-start"><MyCard /></div>
        <Board />
      </div>
      <OwnerDiagnostics />
    </div>
  );
}
