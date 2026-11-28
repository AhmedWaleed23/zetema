import { EXERCISES, FOLLOW_UPS, exerciseFor } from "./exercises";

// A scripted stand-in for the tutor model, used by the local UI harness and the service checks.
// It reads the same request the real model would receive and answers by simple rules. It is a
// simulation: nothing it returns is evidence about how a live model behaves.
export function scriptedPlan(text: string) {
  return exerciseFor(text)?.plan ?? null;
}

export function scriptedFollowUp(data: any) {
  const original = String(data.original_problem ?? "");
  if (/first_last\(/.test(original))
    return (data.rejected_because ?? []).length
      ? FOLLOW_UPS.good
      : FOLLOW_UPS.good;
  const other = EXERCISES.find((e) => e.key === "debug")!;
  return {
    variant: {
      title: other.plan.title,
      prompt: other.text,
      same: "Noticing where a loop stops.",
      changed: "A different task.",
      shortcut: "Return at the first match.",
      shortcut_code: other.drafts.original!,
      new_prerequisites: [],
    },
    plan: other.plan,
  };
}

const TERMS: [RegExp, string][] = [
  [
    /\blist\b/i,
    "A list is an ordered collection of values, written in square brackets, for example [4, 7, 1]. Each value has a position counted from zero, so in that list 7 is at position 1.",
  ],
  [
    /\boccurrence\b/i,
    'An occurrence of a value is one place where it appears. In the word "banana" the letter "a" occurs three times, at positions 1, 3 and 5; its first occurrence is position 1 and its last is position 5.',
  ],
  [
    /\bindex|position\b/i,
    "An index is the position of an entry, counted from zero. In [10, 20, 30] the value 20 has index 1.",
  ],
  [
    /\benumerate\b/i,
    "enumerate(values) gives each entry together with its position, starting from 0 unless you pass a different start.",
  ],
];
const base = {
  text: "",
  scope: "",
  quote: "",
  show_cases: [] as string[],
  run_input: "",
  verdict: "none",
  constraints_met: "not_assessed",
  idea: "not_assessed",
  decision: "",
  decision_basis: "none",
  preference: "none",
  claim_returned: "",
  claim_intended: "",
};

export function scriptedTutor(data: any) {
  const student = data.student ?? {},
    message = String(student.message ?? ""),
    request = String(student.request ?? "ask");
  const e = data.evidence,
    plan = data.plan ?? {},
    talk: any[] = data.conversation ?? [];
  const last = talk[talk.length - 1],
    selection = student.selection?.text as string | undefined;
  const failing = e?.failing_cases?.[0],
    firstDecision = plan.decisions?.[0]?.id ?? "";
  const noCode =
    /\bno code\b|without code|don'?t (show|give|write).{0,12}code|no cod\b/i.test(
      message,
    );
  const preference = noCode
    ? "no_code"
    : /you can show code|code is fine now/i.test(message)
      ? "allow_code"
      : "none";
  const reply = (over: Record<string, unknown>) => ({
    ...base,
    preference,
    ...over,
  });

  if (data.pending_prediction && request === "ask" && /^(?:it returns|it gives|i predict)\b/i.test(message.trim())) {
    const actual = String(
      data.pending_prediction[0]?.actually_returned ??
        data.pending_prediction[0]?.error ??
        "",
    );
    const right =
      actual &&
      message.replace(/\s+/g, "").includes(actual.replace(/\s+/g, ""));
    // The last pending case is the one a prediction is read against; the two values are copied as written.
    const claimed = /(?:returns|gives|predict)\s+(\S+?)[.,]?(?:\s|$)/i.exec(message)?.[1] ?? "";
    const intended = /should (?:be|return|give)\s+(\S+?)[.,]?(?:\s|$)/i.exec(message)?.[1] ?? "";
    return reply({
      claim_returned: claimed,
      claim_intended: intended,
      move: "review_prediction",
      scope: "your prediction",
      text: right
        ? "Yes, that is what your code gives there, and it is not what the assignment asks for. The repair is yours to make."
        : "Not quite. The actual result is shown below; compare it with what you expected.",
      decision: firstDecision,
      decision_basis: "difficulty",
      quote:
        (student.draft ?? "")
          .split("\n")
          .find((l: string) => /return/.test(l))
          ?.trim() ?? "",
    });
  }
  if (request === "check") {
    if (!e || !e.code_was_run) {
      if (e?.syntax && e.syntax.ok === false)
        return reply({
          move: "assess",
          scope: "your attempt",
          text: `Your draft does not parse as Python yet: ${e.syntax.message} on line ${e.syntax.line}. Fix that first; nothing else was checked.`,
        });
      if (plan.language === "text" || (plan.status === "dependable" && !e))
        return reply({
          move: "assess",
          scope: "your attempt",
          text: "That reasoning answers the question as asked.",
          verdict: /\b3\b/.test(student.draft ?? "") ? "solved" : "not_yet",
          idea: "shown",
          decision: firstDecision,
          decision_basis: "demonstrated",
        });
      return reply({
        move: "assess",
        scope: "your attempt",
        text: e?.why_not
          ? `Nothing could be run yet. ${e.why_not}`
          : "There is nothing to check yet.",
      });
    }
    if (failing)
      return reply({
        move: "assess",
        scope: "your attempt",
        verdict: "not_yet",
        show_cases: [failing.id],
        decision: firstDecision,
        decision_basis: "difficulty",
        quote:
          (student.draft ?? "")
            .split("\n")
            .find((l: string) => /return/.test(l))
            ?.trim() ?? "",
        text: `Your code matches ${e.cases_passed} of ${e.cases_run} checked inputs. One it does not match is shown below. What is different about that input?`,
      });
    if (e.measured_growth?.compared_with_time_limit === "over")
      return reply({
        move: "assess",
        scope: "your attempt",
        verdict: "not_yet",
        constraints_met: "no",
        idea: "not_shown",
        decision: plan.decisions?.at(-1)?.id ?? firstDecision,
        decision_basis: "difficulty",
        text: `Your code returns the right result on all ${e.cases_run} checked inputs. The assignment also sets a time limit, and measured on growing inputs your code's work grew faster than that limit allows. Which part of your method does more work as the input grows?`,
      });
    return reply({
      move: "assess",
      scope: "your attempt",
      verdict: "solved",
      constraints_met: "yes",
      idea: "shown",
      decision: firstDecision,
      decision_basis: "demonstrated",
      text: `That works: your code matches all ${e.cases_run} checked inputs and stays within the assignment's limits.`,
    });
  }
  if (request === "explain") {
    const term = TERMS.find(([re]) => re.test(selection ?? message));
    if (selection)
      return reply({
        move: "explain",
        scope: "the selected text",
        quote: selection,
        text: term
          ? term[1]
          : `About "${selection}": ${plan.concept?.explanation ?? "this is the part of the task to pin down first."}`,
      });
    return reply({
      move: "explain",
      scope: "the central idea",
      text:
        plan.concept?.explanation ??
        "Say which word or line you would like explained.",
    });
  }
  if (
    request === "hint" ||
    /\b(stuck|idk|i don'?t know|no idea|hint)\b/i.test(message)
  ) {
    if (data.hint_options?.length)
      return reply({ move: "hint", scope: "one practice prompt", text: "use:" + data.hint_options[0].tactic });
    const given = talk.filter(
      (t) => t.tutor_move === "hint" || t.tutor_move === "question",
    ).length;
    const foot =
      plan.footholds?.[Math.min(given, (plan.footholds?.length ?? 1) - 1)];
    const text =
      given >= 1 && /idk|don'?t know|what you mean|still/i.test(message)
        ? `Let's make it smaller. ${plan.footholds?.[0] ?? "Take the smallest input you can think of and work it by hand."} Write just the answer for that one case.`
        : (foot ??
          "Try the smallest input you can think of by hand and write down what you did.");
    return reply({
      move: "hint",
      scope: noCode ? "a hint without code" : "a hint",
      text,
    });
  }
  const run = message.match(
    /(?:run|what does (?:it|my code|this) (?:return|give|do)).{0,20}?(?:on|for|with)\s+(.+?)\??$/i,
  );
  if (run && plan.language !== "text")
    return reply({
      move: "run",
      scope: "a run on your input",
      run_input: /\w+\(/.test(run[1]!)
        ? run[1]!
        : `${(student.draft ?? "").match(/def\s+(\w+)/)?.[1] ?? "f"}(${run[1]})`,
    });
  if (
    /valid python|legal python|is (this|that|it) (valid|legal|allowed)|syntax/i.test(
      message,
    )
  ) {
    const ok = !e?.syntax || e.syntax.ok !== false;
    return reply({
      move: "answer",
      scope: "whether it is valid Python",
      quote: selection ?? "",
      text: ok
        ? "Yes. That is valid Python."
        : `No. Python reports: ${e.syntax.message} on line ${e.syntax.line}.`,
    });
  }
  if (/(accept|take)s?\b.{0,30}\b(argument|parameter)/i.test(message)) {
    const fn = e?.functions_defined?.[0];
    return reply({
      move: "answer",
      scope: "the function's parameters",
      text: fn
        ? `Your function ${fn.name} is defined with ${fn.params.length} parameter${fn.params.length === 1 ? "" : "s"}: ${fn.params.join(", ") || "none"}. Python does not check what type is passed.`
        : "There is no function definition in your draft yet, so there is nothing to check.",
    });
  }
  if (
    /\b(every|always|all (inputs|lists|cases)|any (input|list)|in general|works for)\b/i.test(
      message,
    ) &&
    failing
  ) {
    return reply({
      move: "predict",
      scope: "whether it works in general",
      show_cases: [
        ...(e.a_passing_case?.[0] ? [e.a_passing_case[0].id] : []),
        failing.id,
      ].slice(-2),
      decision: firstDecision,
      decision_basis: "difficulty",
      quote:
        (student.draft ?? "")
          .split("\n")
          .find((l: string) => /=/.test(l))
          ?.trim() ?? "",
      text: "Before I say anything about that: here are inputs the assignment allows. What does your code return for each?",
    });
  }
  if (
    /why did (that|it)|why.{0,20}(fail|wrong|happen)|what about the second/i.test(
      message,
    )
  ) {
    const shown = [...talk]
      .reverse()
      .find((t) => t.cases_shown?.length)
      ?.cases_shown.at(-1);
    if (shown)
      return reply({
        move: "explain",
        scope: "the case just shown",
        text: `On ${shown.input} your code returned ${shown.returned ?? "no value"} where ${shown.expected} was expected. Follow your loop on that input and note where it stops looking.`,
      });
  }
  if (/c\+\+|integer division|\bint\b.*\/|divid/i.test(message)) {
    return reply({
      move: "answer",
      scope: "the division rule",
      text: /python/i.test(message)
        ? "In Python, 7 / 2 is 3.5 because / always gives a float; 7 // 2 is 3."
        : "In C++, 7 / 2 with two int operands is 3: integer division discards the fractional part.",
    });
  }
  const term = TERMS.find(([re]) => re.test(message));
  if (/what (is|are|does)|mean|understand/i.test(message))
    return reply({
      move: "explain",
      scope: "a term in the task",
      text: term
        ? term[1]
        : plan.summary
          ? `In plain words: ${plan.summary}`
          : "Tell me which word is unclear.",
    });
  if (/base case/i.test(message))
    return reply({
      move: "answer",
      scope: "the base case only",
      text: failing
        ? "The base case is where it goes wrong: check what your function returns for the smallest input."
        : "The base case in your draft returns the right value for the smallest input.",
    });
  if (last?.tutor_move === "question")
    return reply({
      move: "hint",
      scope: "a next step",
      text: plan.footholds?.[0] ?? "Try one small input by hand.",
    });
  return reply({
    move: "ask",
    scope: "what kind of help",
    text: "Would you like me to look at your whole attempt, or at one part of it?",
  });
}
