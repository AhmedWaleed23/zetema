import { useEffect, useRef, useState, type FormEvent } from "react";
import { LogoMark } from "../../src/components/brand";
import { MathContent } from "../../src/components/math-content";
import { checkSolutionSet, isMathematicalSubmission, type SolutionSetFeedback } from "./solution-set";

const stages = ["Study", "Complete", "Explain", "Try on your own"];
const hints = [
  "A product is zero when at least one of its factors is zero. What possibilities does that give you?",
  "Set each factor equal to zero separately. Solve each of those equations, then put the answers together in one set.",
];

type Submission = { answer: string; working: string; feedback: SolutionSetFeedback };
type LessonState = {
  stage: number;
  furthest: number;
  practice: string;
  practiceFeedback: SolutionSetFeedback | null;
  hintsSeen: number;
  solutionRevealed: boolean;
  explanation: string;
  comparisonRevealed: boolean;
  independent: string;
  working: string;
  formatFeedback: SolutionSetFeedback | null;
  submission: Submission | null;
};

const initialState = (): LessonState => ({
  stage: 0, furthest: 0, practice: "", practiceFeedback: null,
  hintsSeen: 0, solutionRevealed: false, explanation: "", comparisonRevealed: false,
  independent: "", working: "", formatFeedback: null, submission: null,
});

function Feedback({ result, id }: { result: SolutionSetFeedback; id: string }) {
  const formatIssue = result.status === "unsupported" || result.status === "empty";
  const titles = {
    empty: "An answer is needed",
    unsupported: "Format not recognized",
    incomplete: "A solution is missing",
    incorrect: "Check the values in your set",
    correct: "Complete solution set",
  };
  return (
    <div id={id} className={`feedback ${result.status === "correct" ? "feedback-correct" : formatIssue ? "feedback-format" : "feedback-revise"}`}
      role={formatIssue ? "alert" : "status"}>
      <p className="feedback-title">{titles[result.status]}</p>
      <p>{result.message}</p>
    </div>
  );
}

function WorkedSteps({ variant }: { variant: "example" | "practice" | "independent" }) {
  const rows = variant === "example" ? [
    ["Put everything on one side", "$x^2 - x = 0$", "Subtract x from both sides to preserve equality."],
    ["Show it as a product", "$x(x - 1) = 0$", "Factor out the common x."],
    ["Keep every possibility", "$x = 0$ or $x - 1 = 0$", "A product is zero when at least one factor is zero."],
    ["Solve and check", "$x \\in \\{0, 1\\}$", "Both values satisfy the original equation. The two factor cases account for every solution."],
  ] : variant === "practice" ? [
    ["Consider each factor", "$x = 0$ or $x - 3 = 0$", "At least one factor of the product must be zero."],
    ["Solve both cases", "$x \\in \\{0, 3\\}$", "Zero and three both satisfy the original equation."],
  ] : [
    ["Put everything on one side", "$x^2 - 4x = 0$", "Subtract 6x from both sides and combine like terms."],
    ["Show it as a product", "$x(x - 4) = 0$", "Factor out x."],
    ["Keep every possibility", "$x = 0$ or $x - 4 = 0$", "Set each factor equal to zero."],
    ["Solve and check", "$x \\in \\{0, 4\\}$", "For zero, both sides are zero. For four, both sides are 24."],
  ];
  return (
    <ol className="worked-steps">
      {rows.map(([goal, equation, reason], index) => (
        <li key={goal}>
          <span className="step-number" aria-hidden="true">{index + 1}</span>
          <div>
            <p className="step-goal">{goal}</p>
            <MathContent className="step-equation">{equation}</MathContent>
            <p className="step-reason">{reason}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function MissingRootLesson() {
  const [state, setState] = useState(initialState);
  const [resetCount, setResetCount] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const explanationEditor = useRef<HTMLTextAreaElement>(null);
  const patch = (changes: Partial<LessonState>) => setState(previous => ({ ...previous, ...changes }));
  const independentLocked = state.stage === 3 && state.submission === null;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [state.stage, resetCount]);

  function goTo(stage: number) {
    if (independentLocked) return;
    setState(previous => ({ ...previous, stage, furthest: Math.max(previous.furthest, stage) }));
  }

  function reset() {
    setState(initialState());
    setResetCount(previous => previous + 1);
  }

  function checkPractice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    patch({ practiceFeedback: checkSolutionSet(state.practice, [0, 3]) });
  }

  function submitIndependent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.submission) return;
    const feedback = checkSolutionSet(state.independent, [0, 4]);
    if (!isMathematicalSubmission(feedback)) {
      patch({ formatFeedback: feedback });
      return;
    }
    patch({ submission: { answer: state.independent, working: state.working, feedback }, formatFeedback: null });
  }

  return (
    <div className="lesson-shell">
      <a className="skip-link" href="#lesson-task">Skip to lesson</a>
      <header className="site-header">
        <span className="brand"><LogoMark className="brand-mark" /> ExplainIt</span>
        <button className="button button-quiet" type="button" onClick={reset}>Restart lesson</button>
      </header>

      <main>
        <div className="lesson-intro">
          <p className="eyebrow">A short algebra lesson <span aria-hidden="true">/</span> Public demo</p>
          <h1>Keep every solution.</h1>
          <p>See a method, complete a step, explain the idea, then try it yourself.</p>
          <p className="privacy-note">Your work stays in this tab. Restarting or reloading clears it.</p>
        </div>

        <nav aria-label="Lesson progress" className="lesson-progress">
          <ol>
            {stages.map((label, index) => (
              <li key={label}>
                <button type="button" aria-current={state.stage === index ? "step" : undefined}
                  disabled={index > state.furthest || (independentLocked && index !== 3)}
                  onClick={() => goTo(index)}>
                  <span className="progress-number" aria-hidden="true">{index + 1}</span>
                  <span>{label}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <section id="lesson-task" className="lesson-task" aria-labelledby="stage-heading">
          <div className="task-heading">
            <p className="eyebrow">{state.submission && state.stage === 3 ? "Lesson complete" : `Part ${state.stage + 1} of 4`}</p>
            <h2 id="stage-heading" tabIndex={-1} ref={heading}>{[
              "Study a worked example", "Complete the solution set", "Explain the idea", "Try a new problem on your own",
            ][state.stage]}</h2>
          </div>

          {state.stage === 0 && (
            <>
              <p className="task-description">Find every real number that makes this equation true.</p>
              <div className="problem-statement"><MathContent>$x^2 = x$</MathContent><span className="checked-label">Checked example</span></div>
              <div className="lesson-card"><WorkedSteps variant="example" /></div>
              <p className="takeaway"><strong>The idea to keep:</strong> considering each factor gives every possibility.</p>
              <div className="task-actions"><button className="button button-primary" type="button" onClick={() => goTo(1)}>Complete the next example <span aria-hidden="true">→</span></button></div>
            </>
          )}

          {state.stage === 1 && (
            <>
              <p className="task-description">The first steps are done. Finish by writing every real solution.</p>
              <div className="problem-statement"><MathContent>$x^2 = 3x$</MathContent></div>
              <div className="lesson-card">
                <ol className="worked-steps practice-start">
                  <li><span className="step-number" aria-hidden="true">1</span><div><p className="step-goal">Put everything on one side</p><MathContent className="step-equation">$x^2 - 3x = 0$</MathContent></div></li>
                  <li><span className="step-number" aria-hidden="true">2</span><div><p className="step-goal">Show it as a product</p><MathContent className="step-equation">$x(x - 3) = 0$</MathContent></div></li>
                </ol>
                <form className="answer-form" onSubmit={checkPractice} noValidate>
                  <label htmlFor="practice-answer">3. Keep every possibility: all real solutions</label>
                  <p id="practice-format" className="field-help">Separate values with commas. Either order is fine.</p>
                  <div className="answer-row">
                    <input id="practice-answer" type="text" autoComplete="off" spellCheck={false} maxLength={256}
                      value={state.practice} onChange={event => patch({ practice: event.target.value, practiceFeedback: null })}
                      aria-invalid={state.practiceFeedback?.status === "unsupported" || state.practiceFeedback?.status === "empty" || undefined}
                      aria-describedby={`practice-format${state.practiceFeedback ? " practice-feedback" : ""}`} />
                    <button className="button button-primary" type="submit">Check answer</button>
                  </div>
                  {state.practiceFeedback && <Feedback result={state.practiceFeedback} id="practice-feedback" />}
                </form>
              </div>
              <div className="help-actions" aria-label="Practice help">
                <button className="button button-secondary" type="button" disabled={state.hintsSeen === 2 || state.solutionRevealed}
                  onClick={() => patch({ hintsSeen: Math.min(2, state.hintsSeen + 1) })}>
                  {state.hintsSeen === 2 ? "Both hints shown" : `Show hint ${state.hintsSeen + 1}`}
                </button>
                <button className="button button-quiet" type="button" disabled={state.solutionRevealed}
                  onClick={() => patch({ solutionRevealed: true })}>{state.solutionRevealed ? "Solution shown" : "Show solution"}</button>
              </div>
              <div aria-live="polite" className="practice-help">
                {hints.slice(0, state.hintsSeen).map((hint, index) => <aside className="hint" key={hint}><p className="eyebrow">Hint {index + 1} of 2</p><p>{hint}</p></aside>)}
                {state.solutionRevealed && <section className="lesson-card revealed-solution" aria-labelledby="practice-solution-title">
                  <h3 id="practice-solution-title">Checked worked solution</h3>
                  <p className="field-help">You chose to see the solution for this practice problem.</p>
                  <WorkedSteps variant="practice" />
                </section>}
              </div>
              <div className="task-actions">
                <button className="button button-quiet" type="button" onClick={() => goTo(0)}>Back to example</button>
                <button className="button button-primary" type="button" disabled={state.practiceFeedback?.status !== "correct" && !state.solutionRevealed}
                  onClick={() => goTo(2)}>Continue to explanation <span aria-hidden="true">→</span></button>
              </div>
              {state.practiceFeedback?.status !== "correct" && !state.solutionRevealed && <p className="field-help">Complete the set or choose Show solution to continue.</p>}
            </>
          )}

          {state.stage === 2 && (
            <>
              <div className="explanation-prompt">
                <MathContent>A learner divides both sides of $x^2 = 3x$ by $x$ and gets $x = 3$.</MathContent>
                <p><strong>Why might that lose a solution?</strong> If you use division safely, explain the cases.</p>
              </div>
              <div className="lesson-card explanation-card">
                <label htmlFor="explanation">Your explanation</label>
                <p id="explanation-help" className="field-help">One or two sentences is enough. Focus on the reasoning.</p>
                <textarea id="explanation" ref={explanationEditor} rows={4} maxLength={2000} value={state.explanation}
                  onChange={event => patch({ explanation: event.target.value })} aria-describedby="explanation-help" />
                <button className="button button-secondary" type="button" disabled={!state.explanation.trim() && !state.comparisonRevealed}
                  onClick={() => state.comparisonRevealed ? explanationEditor.current?.focus() : patch({ comparisonRevealed: true })}>
                  {state.comparisonRevealed ? "Revise your explanation" : "Compare with a checked explanation"}
                </button>
                {state.comparisonRevealed && <div className="model-explanation" role="status">
                  <h3>Checked model explanation</h3>
                  <MathContent>{"Dividing by $x$ assumes $x \\ne 0$. But $x = 0$ also satisfies the original equation, so check it separately. When $x \\ne 0$, division gives $x = 3$. Keeping both cases gives $\\{0, 3\\}$."}</MathContent>
                  <p className="comparison-question">Does your sentence explain the nonzero condition and keep the zero case? Revise it above if you want.</p>
                  <p className="field-help">This is a self-review against a checked example, not an automated assessment of your sentence.</p>
                </div>}
              </div>
              <div className="task-actions">
                <button className="button button-quiet" type="button" onClick={() => goTo(1)}>Back to practice</button>
                <button className="button button-primary" type="button" disabled={!state.comparisonRevealed || !state.explanation.trim()}
                  onClick={() => goTo(3)}>Try a new problem <span aria-hidden="true">→</span></button>
              </div>
              <p className="field-help">In the next part, examples and help stay hidden until you submit your answer.</p>
            </>
          )}

          {state.stage === 3 && (
            <>
              <p className="task-description">Solve over the real numbers. Find the complete solution set.</p>
              <div className="problem-statement"><MathContent>$x^2 + 2x = 6x$</MathContent><span className="checked-label">Independent practice</span></div>
              {!state.submission && <p className="independent-note">Work on your own first. Examples, hints, and correctness feedback will be available after you submit.</p>}
              <form className="lesson-card independent-form" onSubmit={submitIndependent} noValidate>
                <label htmlFor="independent-answer">{state.submission ? "Your submitted solution set" : "All real solutions"}</label>
                <p id="independent-format" className="field-help">Separate values with commas.</p>
                <input id="independent-answer" type="text" autoComplete="off" spellCheck={false} maxLength={256}
                  value={state.submission?.answer ?? state.independent} readOnly={Boolean(state.submission)}
                  onChange={event => patch({ independent: event.target.value, formatFeedback: null })}
                  aria-invalid={Boolean(state.formatFeedback) || undefined}
                  aria-describedby={`independent-format${state.formatFeedback ? " independent-format-feedback" : ""}`} />
                <label htmlFor="working">Your working <span className="optional">(optional)</span></label>
                <textarea id="working" rows={4} maxLength={3000} value={state.submission?.working ?? state.working}
                  readOnly={Boolean(state.submission)} onChange={event => patch({ working: event.target.value })} />
                {state.formatFeedback && <Feedback result={state.formatFeedback} id="independent-format-feedback" />}
                {!state.submission && <button className="button button-primary" type="submit">Submit independent answer</button>}
                {state.submission && <Feedback result={state.submission.feedback} id="independent-feedback" />}
              </form>
              {state.submission && <>
                <section className="lesson-card independent-review" aria-labelledby="independent-solution-title">
                  <h3 id="independent-solution-title">Review the checked solution</h3>
                  <p className="field-help">Your first answer is kept above. The checker assessed the solution set; compare your working yourself.</p>
                  <WorkedSteps variant="independent" />
                </section>
                <p className="takeaway"><strong>You completed the lesson.</strong> Finding every valid answer matters as much as finding one.</p>
                <div className="task-actions">
                  <button className="button button-secondary" type="button" onClick={() => goTo(2)}>Review your explanation</button>
                  <button className="button button-primary" type="button" onClick={reset}>Start again</button>
                </div>
              </>}
            </>
          )}
        </section>

        <aside className="research-note" aria-labelledby="why-heading">
          <h2 id="why-heading">Why this helps</h2>
          <p>A worked example shows a method. Completing a missing step and explaining why it works lets you use the idea yourself. Then a new problem gives you a chance to try without help.</p>
          <p>These activities are informed by learning research. This demo has not been evaluated for learning outcomes.</p>
          <ul className="research-links">
            <li><a href="https://doi.org/10.1207/s15516709cog1803_3" target="_blank" rel="noreferrer">Self-explanation · Chi et al.</a></li>
            <li><a href="https://doi.org/10.1080/00220970209599510" target="_blank" rel="noreferrer">Fading worked examples · Renkl et al.</a></li>
            <li><a href="https://doi.org/10.1073/pnas.2422633122" target="_blank" rel="noreferrer">Assisted performance and learning · Bastani et al.</a></li>
          </ul>
        </aside>
      </main>
      <footer className="site-footer">ExplainIt <span aria-hidden="true">·</span> Checked content. Your own reasoning.</footer>
    </div>
  );
}
