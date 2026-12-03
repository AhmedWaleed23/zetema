import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Code2, FlaskConical, Loader2, MessageSquareText, Repeat2 } from "lucide-react";
import { APP_NAME, APP_TAGLINE, Wordmark } from "@/components/brand";
import { useAppAuth } from "@/lib/auth";

const steps = [
  { icon: Code2, title: "Bring your own Python problem", body: "Paste a question, upload a photo, or pick a PDF page. Start in a private workspace with no answer shown." },
  { icon: MessageSquareText, title: "Ask about the exact line you’re stuck on", body: "Select a line of code and ask a narrow question or request a hint. The tutor answers what you asked and leaves the decision to you." },
  { icon: FlaskConical, title: "Run real Python checks locally", body: "Test your draft on your own inputs or checked cases. When a rule fails, predict what your code does before repairing it." },
  { icon: Repeat2, title: "Apply the same reasoning in a new context", body: "After your fix passes, try a generated follow-up with no hint connecting the problems, and review your first unaided attempt in My Practice." },
];

const demoStages = [
  {
    label: "Ask about one line",
    heading: "Same line, narrow question",
    code: "largest = 0",
    content: "Student asks: “Is `largest = 0` valid Python?” Tutor replies: “Yes, that assignment is valid Python.” No spoiler, no unsolicited rewrite—the choice of starting value stays yours.",
  },
  {
    label: "Test your rule",
    heading: "Predict on a failing input",
    code: "greatest([-8, -3])",
    content: "Student asks: “I start at 0 and replace it whenever I see a larger number. Will that always work?”",
    feedback: "What would your function return for `[-8, -3]`? Predict it first—the result is held back until you answer, and you make the repair.",
  },
  {
    label: "New context",
    heading: "Same reasoning, different setting",
    code: "earliest_event(timestamps)",
    content: `After your repair passes, ${APP_NAME} generates a fresh problem—such as finding the earliest timestamp in an unordered stream—with no label linking it back. Your first unaided attempt is recorded separately in My Practice.`,
  },
];

function WorkedExample() {
  const [selected, setSelected] = useState(0);
  const stage = demoStages[selected]!;

  return (
    <section id="example" aria-labelledby="example-title" className="scroll-mt-6 rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">Python practice walkthrough</p>
      <h2 id="example-title" className="font-display mt-2 text-2xl font-extrabold">Greatest number in a list</h2>
      <p className="mt-2 text-sm text-muted-foreground">Try each stage to see how a student asks for help, tests a rule, and applies the same reasoning in a new context.</p>
      <div role="group" aria-label="Example stages" className="mt-5 flex flex-wrap gap-2">
        {demoStages.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={selected === index}
            onClick={() => setSelected(index)}
            className={`rounded-full border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              selected === index ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary"
            }`}
          >
            {index + 1}. {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true" className="mt-4 min-h-40 rounded-2xl bg-secondary/60 p-4">
        <h3 className="font-display text-lg font-bold">{stage.heading}</h3>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-card px-3 py-2 font-mono text-xs">{stage.code}</pre>
        <p className="mt-2 text-sm leading-relaxed">{stage.content}</p>
        {"feedback" in stage && (
          <div className="mt-3 rounded-xl border-l-4 border-warn bg-warn-soft p-3 text-sm">
            <p className="font-semibold text-warn">Example tutor prompt</p>
            <p className="mt-1">{stage.feedback}</p>
          </div>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Sample walkthrough with prewritten turns. No account needed.</p>
    </section>
  );
}

export default function Landing() {
  const { hasClerk, reviewerAccessEnabled, enterReviewerMode, enteringReviewer, reviewerError } = useAppAuth();
  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Wordmark />
        <div className="flex items-center gap-2">
          {hasClerk && (
            <>
              <Link href="/sign-in" className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-secondary" data-testid="link-sign-in">Sign in</Link>
              <Link href="/sign-up" className={`rounded-full px-4 py-2 text-sm font-semibold ${reviewerAccessEnabled ? "border border-[#E4DDD0] hover:bg-secondary" : "bg-primary text-primary-foreground"}`} data-testid="link-sign-up">Join</Link>
            </>
          )}
          {reviewerAccessEnabled && (
            <button
              type="button"
              disabled={enteringReviewer}
              onClick={() => void enterReviewerMode()}
              data-testid="button-header-reviewer"
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {enteringReviewer ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              Try live workspace
            </button>
          )}
        </div>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-10 md:grid-cols-[1.15fr_1fr] md:pt-20">
          <div className="rise">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Python practice · Keep the idea yours</p>
            <h1 className="font-display mt-3 text-5xl font-extrabold leading-[1.02] md:text-7xl">Ask for help without giving away the idea.</h1>
            <p className="mt-5 max-w-lg text-lg text-muted-foreground">{APP_NAME} is a Python-first practice workspace. Bring your own class problem, ask scoped questions grounded in your draft, run real local checks, make the repair yourself, and practice applying the same reasoning in a new context.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {reviewerAccessEnabled ? (
                <>
                  <button
                    type="button"
                    disabled={enteringReviewer}
                    onClick={() => void enterReviewerMode()}
                    data-testid="button-try-reviewer"
                    className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
                  >
                    {enteringReviewer ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                    {enteringReviewer ? "Opening workspace…" : "Try Live Workspace (No Account Needed)"}
                    {!enteringReviewer ? <ArrowRight className="h-4 w-4" aria-hidden /> : null}
                  </button>
                  {hasClerk && (
                    <Link href="/sign-up" className="inline-flex items-center gap-2 rounded-full border border-[#E4DDD0] bg-card px-5 py-3 text-sm font-semibold hover:bg-secondary" data-testid="button-get-started">
                      Create account
                    </Link>
                  )}
                </>
              ) : (
                <Link href="/sign-up" className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:opacity-90" data-testid="button-get-started">Start practising <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              )}
            </div>
            {reviewerError && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{reviewerError}</p>}
          </div>
          <WorkedExample />
        </section>
        <section className="border-y bg-card/60">
          <ol className="mx-auto grid max-w-6xl gap-px px-4 py-14 md:grid-cols-4 md:gap-8">
            {steps.map((s, i) => (
              <li key={s.title} className="rise py-4" style={{ animationDelay: `${i * 80}ms` }}>
                <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
                <s.icon className="mt-2 h-6 w-6 text-primary" aria-hidden />
                <h2 className="font-display mt-3 text-lg font-bold">{s.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h2 className="font-display text-3xl font-extrabold">Honest by design</h2>
          <p className="mt-3 text-muted-foreground">Execution checks come from running your Python code locally; AI wording can still be wrong, and passing a follow-up right after practice is not proof of long-term mastery. Your practice record stays private and separates unaided attempts from assisted work. The worked-solution explanation flow also remains available in the Library.</p>
        </section>
      </main>
      <footer className="border-t py-6 text-center text-sm text-muted-foreground">{APP_NAME} · {APP_TAGLINE}</footer>
    </div>
  );
}
