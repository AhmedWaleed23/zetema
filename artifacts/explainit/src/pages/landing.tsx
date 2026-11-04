import { Link } from "wouter";
import { ArrowRight, Lock, MessageSquareText, ShieldCheck, Send } from "lucide-react";
import { Wordmark } from "@/components/brand";

const steps = [
  { icon: MessageSquareText, title: "Read a checked solution", body: "Start from a worked, numbered solution. The answer is known; the why is your job." },
  { icon: Lock, title: "Explain the whole thing, privately", body: "One entry, your words. Why the method applies, why each step is allowed, which assumptions matter." },
  { icon: ShieldCheck, title: "Get honest, private feedback", body: "Separate scores for correctness, reasoning and clarity, with quotes from your own text." },
  { icon: Send, title: "Publish only when you choose", body: "Passing review unlocks a Publish button. Nothing is shared automatically." },
];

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
            <h1 className="font-display mt-3 text-5xl font-extrabold leading-[1.02] md:text-7xl">You don't really get it until you can explain it.</h1>
            <p className="mt-5 max-w-lg text-lg text-muted-foreground">ExplainIt is a learning community for maths and introductory programming. Take a solved problem, explain the whole reasoning in your own words, and get private AI feedback before you decide to share.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/sign-up" className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground hover:opacity-90" data-testid="button-get-started">Start explaining <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <Link href="/sign-in" className="rounded-full border px-6 py-3 font-semibold hover:bg-secondary" data-testid="button-sign-in-hero">I have an account</Link>
            </div>
          </div>
          <div className="rise relative" style={{ animationDelay: "120ms" }} aria-hidden>
            <div className="paper-dots absolute -inset-4 rounded-[2rem]" />
            <div className="relative space-y-3 rounded-3xl border bg-card p-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Illustrative demo · not live AI feedback</p>
              <p className="font-mono text-sm text-muted-foreground">Solve x^2 = x over the reals</p>
              <div className="rounded-xl bg-secondary/70 px-4 py-2 font-mono text-sm">x(x - 1) = 0</div>
              <div className="rounded-2xl border-l-4 border-warn bg-warn-soft p-3 text-sm"><span className="font-semibold text-warn">"Divide both sides by x..."</span><p className="mt-1 text-foreground/80">Dividing by x loses the solution x = 0. Why can't we divide here?</p></div>
              <div className="flex gap-2 text-xs font-semibold">
                <span className="rounded-full bg-warn-soft px-2.5 py-1 text-warn">Missing solution: x = 0</span>
                <span className="rounded-full bg-muted px-2.5 py-1">Publish locked</span>
              </div>
              <div className="rounded-2xl border-l-4 border-success bg-success-soft p-3 text-sm"><span className="font-semibold text-success">After revising</span><p className="mt-1 text-foreground/80">"A product is zero only if a factor is zero, so..."</p></div>
            </div>
          </div>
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
