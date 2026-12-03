import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Code2, FlaskConical, Loader2, MessageSquareText, Repeat2 } from "lucide-react";
import { APP_NAME, APP_TAGLINE, Wordmark } from "@/components/brand";
import { useAppAuth } from "@/lib/auth";

const steps = [
  { icon: Code2, title: "Bring any Python problem", body: "Paste a course assignment, LeetCode prompt, photo, or PDF page. Start in a private workspace with no answer shown." },
  { icon: FlaskConical, title: "Dual-oracle sandboxed checks", body: "Before grading your draft, Zetema executes a reference and an independent oracle across every test case in isolated Pyodide CPython." },
  { icon: MessageSquareText, title: "Scoped help & predict-before-repair", body: "Ask about a single line without triggering a full rewrite. When a rule fails, predict what your buggy code returns before repairing it." },
  { icon: Repeat2, title: "Anti-reskin solo transfer ledger", body: "After your fix passes, solve a fresh uncued problem in a new domain. My Practice records unaided transfers separately from assisted fixes." },
];

const demoStages = [
  {
    label: "Dual-oracle check",
    heading: "Refuses to grade unverified tests",
    code: "reference(x) == oracle(x)  # Pyodide WASM",
    content: "Before judging your draft, Zetema executes its own reference implementation and an independent oracle across every proposed test case inside a sandboxed CPython runtime. If they disagree, Zetema abstains rather than fabricating a verdict.",
    calloutLabel: "Zero silent hallucinations",
    feedback: "Only cases confirmed by both independent implementations are allowed to grade your attempt.",
  },
  {
    label: "Predict before repair",
    heading: "Diagnose the failing input first",
    code: "greatest([-8, -3])  # predict output first",
    content: "When your draft starts at `largest = 0` and fails on negative inputs, Zetema holds back the test result until you predict what your buggy code returns—isolating the exact misconception while keeping the repair yours.",
    calloutLabel: "Scoped tutor prompt",
    feedback: "What would your function return for `[-8, -3]`? Predict it first—the output stays held back until you answer, and you make the fix.",
  },
  {
    label: "Solo transfer",
    heading: "Same decision, unfamiliar domain",
    code: "earliest_event(timestamps)  # zero cueing",
    content: `After your repair passes, ${APP_NAME} generates a structurally isomorphic problem in a new domain with no hint linking it back—and logs your first unaided attempt separately from assisted work in My Practice.`,
    calloutLabel: "Honest mastery record",
    feedback: "Assisted repairs and first-try unaided transfers are tracked separately—never conflated.",
  },
];

function VerificationWalkthrough() {
  const [selected, setSelected] = useState(0);
  const stage = demoStages[selected]!;

  return (
    <section id="example" aria-labelledby="example-title" className="scroll-mt-6 rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">How Zetema verifies learning</p>
      <h2 id="example-title" className="font-display mt-2 text-2xl font-extrabold">Verification-first architecture</h2>
      <p className="mt-2 text-sm text-muted-foreground">Inspect each stage of the pipeline: dual-oracle test checking, predict-before-repair probing, and uncued solo transfer.</p>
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
        <div className="mt-3 rounded-xl border-l-4 border-warn bg-warn-soft p-3 text-sm">
          <p className="font-semibold text-warn">{stage.calloutLabel}</p>
          <p className="mt-1">{stage.feedback}</p>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Interactive architecture overview. Launch the live workspace to run real Python checks.</p>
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
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Verification-first Python practice · Keep the idea yours</p>
            <h1 className="font-display mt-3 text-5xl font-extrabold leading-[1.02] md:text-7xl">Ask for help without giving away the idea.</h1>
            <p className="mt-5 max-w-lg text-lg text-muted-foreground">{APP_NAME} is a verification-first Python workspace. Bring any programming problem—{APP_NAME} cross-checks its own test cases with a dual-implementation oracle in sandboxed Python, withholds answers until you predict what your buggy code does, and tests whether you can apply the same decision unaided in a new domain.</p>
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
          <VerificationWalkthrough />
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
          <p className="mt-3 text-muted-foreground">Execution verdicts come from running real Python inside an isolated CPython WASM sandbox—never from an LLM guessing output. If the tutor’s own solution cannot pass dual-oracle checks, {APP_NAME} abstains rather than fabricating feedback. Assisted fixes and first-try unaided transfers stay permanently separated in your private practice record.</p>
        </section>
      </main>
      <footer className="border-t py-6 text-center text-sm text-muted-foreground">{APP_NAME} · {APP_TAGLINE}</footer>
    </div>
  );
}
