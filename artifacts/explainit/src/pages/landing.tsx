import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, Lock, MessageSquareText, ShieldCheck, Send } from "lucide-react";
import { Wordmark } from "@/components/brand";

const steps = [
  { icon: MessageSquareText, title: "Read a checked solution", body: "Start from a worked, numbered solution. The answer is known; the why is your job." },
  { icon: Lock, title: "Explain the whole thing, privately", body: "One entry, your words. Why the method applies, why each step is allowed, which assumptions matter." },
  { icon: ShieldCheck, title: "Get honest, private feedback", body: "Separate scores for correctness, reasoning and clarity, with quotes from your own text." },
  { icon: Send, title: "Publish only when you choose", body: "Passing review unlocks a Publish button. Nothing is shared automatically." },
];

const demoStages = [
  {
    label: "Solution",
    heading: "Find both roots",
    content: "Move x to the left and factor: x(x − 1) = 0. The product is zero when x = 0 or x − 1 = 0, so the solutions are 0 and 1.",
  },
  {
    label: "First draft",
    heading: "An easy mistake to make",
    content: "“Divide both sides by x to get x = 1.”",
    feedback: "This step assumes x ≠ 0. Check x = 0 in the original equation and revise the explanation to account for both roots.",
  },
  {
    label: "Revision",
    heading: "Explain why both roots count",
    content: "“Factoring keeps both possibilities. A product is zero if at least one factor is zero, so x can be 0 or 1. Both values satisfy the original equation.”",
  },
];

function WorkedExample() {
  const [selected, setSelected] = useState(0);
  const stage = demoStages[selected]!;

  return (
    <section id="example" aria-labelledby="example-title" className="scroll-mt-6 rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">Interactive example</p>
      <h2 id="example-title" className="font-display mt-2 text-2xl font-extrabold">Solve x² = x</h2>
      <p className="mt-2 text-sm text-muted-foreground">Try each stage to see how a learner goes from a worked solution to a clearer explanation.</p>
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
        <p className="mt-2 text-sm leading-relaxed">{stage.content}</p>
        {"feedback" in stage && (
          <div className="mt-3 rounded-xl border-l-4 border-warn bg-warn-soft p-3 text-sm">
            <p className="font-semibold text-warn">Example feedback</p>
            <p className="mt-1">{stage.feedback}</p>
          </div>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Sample walkthrough with prewritten feedback. No account needed.</p>
    </section>
  );
}

export default function Landing() {
  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Wordmark />
        <div className="flex gap-2">
          <Link href="/sign-in" className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-secondary" data-testid="link-sign-in">Sign in</Link>
          <Link href="/sign-up" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" data-testid="link-sign-up">Join</Link>
        </div>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-10 md:grid-cols-[1.15fr_1fr] md:pt-20">
          <div className="rise">
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Understand it. Explain it. Pass it on.</p>
            <h1 className="font-display mt-3 text-5xl font-extrabold leading-[1.02] md:text-7xl">Learn by explaining the solution.</h1>
            <p className="mt-5 max-w-lg text-lg text-muted-foreground">ExplainIt is a learning community for maths and introductory programming. Take a solved problem, explain the whole reasoning in your own words, and get private AI feedback before you decide to share.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/sign-up" className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:opacity-90" data-testid="button-get-started">Start explaining <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <a href="#example" className="rounded-full border px-6 py-3 font-semibold hover:bg-secondary">Try the example</a>
            </div>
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
          <p className="mt-3 text-muted-foreground">AI review can miss errors, and its thresholds are uncalibrated prototype settings. A pass is not a guarantee, and a score is not proof of mastery. Example content is labeled as such. No fake learners, no invented votes.</p>
        </section>
      </main>
      <footer className="border-t py-6 text-center text-sm text-muted-foreground">ExplainIt · Understand it. Explain it. Pass it on.</footer>
    </div>
  );
}
