import { Link } from "wouter";
import { Trophy, Upload } from "lucide-react";

function Deferred({ icon, title, body, items }: { icon: React.ReactNode; title: string; body: string; items: string[] }) {
  return (
    <div className="mx-auto max-w-2xl rise">
      <div className="rounded-3xl border bg-card p-8 md:p-10">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">{icon}</div>
        <span className="mt-5 inline-block rounded-full border border-warn bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">Coming in Milestone 2</span>
        <h1 className="font-display mt-3 text-3xl font-extrabold">{title}</h1>
        <p className="mt-2 text-muted-foreground">{body}</p>
        <ul className="mt-5 list-disc space-y-1 pl-5 text-sm">{items.map((i) => <li key={i}>{i}</li>)}</ul>
        <Link href="/explore" className="mt-6 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="link-explore">Explain a checked problem instead</Link>
      </div>
    </div>
  );
}

export function SubmitPage() {
  return <Deferred icon={<Upload className="h-6 w-6" aria-hidden />} title="Submit a problem" body="Problem submission is not live yet. Nothing on this page uploads or generates anything."
    items={["Upload a JPG or PNG (up to 5 MB) or type the problem", "Confirm an editable transcription before solving", "Generated solutions will be labeled AI-generated draft", "Uploads stay private until you choose to share"]} />;
}

export function LeaderboardPage() {
  return <Deferred icon={<Trophy className="h-6 w-6" aria-hidden />} title="Leaderboard" body="Rewards are not active yet, so there is no ranking to show. We will not display placeholder learners or invented points."
    items={["20 XP for your first published explanation per problem", "2 XP per helpful vote from another account, capped per problem", "Levels every 100 XP and badges for consistent clear thinking", "Example contributions never earn rewards"]} />;
}
