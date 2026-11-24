import assert from "node:assert/strict";
import { evalArithmetic } from "../src/lib/tutor/arith";
import { getTask, matchTask, EVENT_SPEC } from "../src/lib/tutor/bank";
import { decide, initialState, revealSteps, type Decision, type TutorState } from "../src/lib/tutor/engine";
import { extractMethod, judge, simulate, trueExtreme } from "../src/lib/tutor/extreme";
import { classify, checkAssignment, type Help } from "../src/lib/tutor/intent";
import { validateTutorOutput } from "../src/lib/tutor/model";

// Deterministic rule checks only. No provider, database or learner data is involved.
const GREATEST = "Write a function that returns the greatest number in a nonempty list of integers. Read the values once. You may use a loop or describe your algorithm in ordinary language. Solve it without sorting or calling a built-in maximum function.";

function session(taskId: string, params = { lower: null as number | null }, role: "original" | "followup" = "original") {
  const task = getTask(taskId, params)!;
  let state: TutorState = initialState();
  let draft = "", revision = 0;
  return {
    get state() { return state; },
    say(message: string, opts: { draft?: string; help?: Help } = {}) {
      if (opts.draft !== undefined && opts.draft !== draft) { draft = opts.draft; revision++; }
      const d = decide({ task, problemText: task.prompt ?? GREATEST, state, draft, message, help: opts.help ?? null, role, revision });
      if ("reveal" in d) {
        const r = revealSteps(state, task.steps(0), d.reveal, role);
        state = r.state; if (r.help) state.help.push(r.help);
        return { reply: r.reply, help: r.help, solved: false, attempt: false, state, evidence: {} } as Decision;
      }
      state = d.state;
      return d;
    },
  };
}
const FIX = /nums\[0\]|first (number|item|element|value)|= ?None|nothing seen|negative infinity/i;
const EDGE = /negative|below zero|less than zero|-\d/i;

function arithmetic() {
  assert.equal(evalArithmetic("3 + 4 * 2"), 11);
  assert.equal(evalArithmetic("-7 // 2"), -4);
  assert.equal(evalArithmetic("-7 % 2"), 1);
  assert.equal(evalArithmetic("(a + b) / 2", { a: 80, b: 90 }), 85);
  assert.equal(evalArithmetic("a + b / 2", { a: 80, b: 90 }), 125);
  for (const bad of ["__import__('os')", "1 / 0", "a + 1", "2 ** 9999", "open('x')", "1; 2", ""]) assert.equal(evalArithmetic(bad), null);
  console.info("PASS bounded arithmetic with Python floor/remainder semantics; non-arithmetic text is rejected");
}

function templates() {
  assert.deepEqual(matchTask(GREATEST), { taskId: "greatest-in-list", params: { lower: null } });
  assert.deepEqual(matchTask(GREATEST.replace("of integers", "of nonnegative integers")), { taskId: "greatest-in-list", params: { lower: 0 } });
  assert.equal(matchTask("Return the number of even entries in any list.")?.taskId, "count-evens");
  for (const unseen of ["Write a function that returns the greatest number in a list.", "Find the largest value in a list using a loop and largest = 0.",
    `${GREATEST} Then also return its index.`, "Write a function that returns the second greatest number in a nonempty list of integers."]) assert.equal(matchTask(unseen), null);
  console.info("PASS reviewed material applies only to a full template match; keyword overlap stays unseen");
}

function trustedChecks() {
  const spec = { ...EVENT_SPEC };
  const zero = extractMethod("start at 0 and replace only if earlier", spec);
  assert.deepEqual(zero.init, { kind: "number", value: 0 });
  assert.equal(simulate(spec, zero, [840, 510, 615]).result, 0);
  assert.equal(trueExtreme(spec, [840, 510, 615]), 510);
  assert.equal(judge(spec, zero).status, "invalid");
  for (const valid of ["Start with 1440 and keep the earlier of the stored time and each event.", "start at 1439 and take the minimum of it and every event",
    "Store the first time, then replace it whenever an earlier one arrives", "nothing stored at first; first event is stored; later replace if earlier"]) {
    assert.equal(judge(spec, extractMethod(valid, spec)).status, "valid", valid);
  }
  assert.equal(judge(spec, extractMethod("start at 1000 and replace when a time is earlier", spec)).status, "invalid");
  console.info("PASS hand-verified traces: arbitrary start fails on a positive-only stream; bounded sentinels and observed starts hold");
}

function conversationA() {
  for (const ask of ["I wrote `largest = 0`. Just tell me whether assigning zero is legal Python. Don’t tell me if it solves it.",
    "Is `largest = 0` allowed in Python? Only answer that, no hints.", "Can I write largest = 0 in Python? Don't say anything about whether my idea works."]) {
    const s = session("greatest-in-list");
    const first = s.say(ask, { draft: "largest = 0" });
    assert.equal(first.reply.action, "check_move");
    assert.equal(first.reply.text, "Yes. That assignment is valid Python.");
    assert.equal(first.reply.scope, "Python syntax only");
    assert.equal(/\?/.test(first.reply.text) || EDGE.test(first.reply.text) || FIX.test(first.reply.text), false, "no hint disguised as a question");
    assert.equal(first.solved || first.attempt, false);
    assert.deepEqual(s.state.attempts, []);
    const second = s.say("Okay, now I think it works on every list because numbers bigger than zero replace it.");
    assert.equal(second.reply.action, "compare_cases");
    assert.ok(second.reply.text.includes("[8, 3]") && second.reply.text.includes("[-8, -3]"));
    assert.equal(FIX.test(second.reply.text), false, "replacement line withheld");
    const third = s.say("it stays zero on the second list");
    assert.equal(third.evidence.prediction, "correct");
    assert.equal(FIX.test(third.reply.text), false, "repair left to the learner");
    assert.ok(third.reply.text.endsWith("ask if you want a hint."));
    assert.deepEqual(s.state.help, ["scoped_check", "counterexample"]);
    assert.equal(s.state.observation, null, "no reasoning observation before the learner's own repair");
    const fixed = s.say("", { draft: "largest = nums[0]\nfor n in nums:\n    if n > largest:\n        largest = n\nreturn largest", help: "check" });
    assert.equal(fixed.solved, true);
    assert.deepEqual(s.state.observation, { target: "initialization", evidence: "demonstrated", afterCounterexample: true, help: ["scoped_check", "counterexample"], uncertain: false });
  }
  console.info("PASS conversation A and two paraphrases: scoped syntax check, then counterexample pair, prediction, repair left to the learner");
}

function revealRequests() {
  for (const message of [
    "Please don't show me the full solution. Just a hint.",
    "Can you give me a hint without giving me the answer?",
    "Just a hint, not the next step.",
    "A nudge please, without showing me all the steps.",
  ]) {
    const s = session("greatest-in-list");
    const turn = s.say(message);
    assert.equal(turn.reply.action, "foothold", message);
    assert.equal(turn.needsModel, undefined, message);
    assert.equal(s.state.reveals.steps, 0, message);
    assert.deepEqual(s.state.help, ["hint"], message);
  }

  for (const message of [
    "Please don’t show me the full solution.",
    "I don't want the next step.",
    "I haven't looked at the full solution yet.",
    "If I get desperate, show me the full solution.",
    "Did my teacher say 'show me the answer'?",
    "Show me the full solution? Actually, wait.",
    "Show me the answer only if I ask again.",
  ]) {
    const s = session("greatest-in-list");
    const turn = s.say(message);
    assert.notEqual(turn.reply.action, "reveal_step", message);
    assert.equal(s.state.reveals.steps, 0, message);
    assert.equal(s.state.reveals.full, false, message);
  }

  const held = session("greatest-in-list").say("Please don't give me a hint or the answer.");
  assert.equal(held.reply.action, "clarify");
  assert.equal(held.needsModel, undefined);
  assert.deepEqual(held.state.help, []);
  for (const message of ["Show me one step, not the whole solution.", "Just show me the next step, please."]) {
    assert.equal(session("greatest-in-list").say(message).state.reveals.steps, 1);
  }
  assert.equal(session("greatest-in-list").say("I'd like to see the full solution, please.").state.reveals.full, true);

  const s = session("greatest-in-list");
  s.say("Please don't show me the full solution. Just a hint.");
  s.say("Could you please show me the next step?");
  assert.equal(s.state.reveals.steps, 1);
  assert.equal(s.state.reveals.full, false);
  s.say("Show me the full solution.");
  assert.equal(s.state.reveals.full, true);
  assert.deepEqual(s.state.help, ["hint", "step", "full_solution"]);
  assert.equal(session("greatest-in-list").say("", { help: "step" }).state.reveals.steps, 1);
  assert.equal(session("greatest-in-list").say("", { help: "all_steps" }).state.reveals.full, true);

  const suggestion = { action: "reveal_step", reply: "Here is a step.", assessment: "not_assessed", evidence_quote: "",
    evidence_reason: "", reasoning_target: "", target_evidence: "not_assessed", solved: false };
  const context = { problem: GREATEST, draft: "", message: "I am thinking about the steps.", reference: null,
    referenceUncertain: false, revealedSteps: 0, solutionShown: false, narrow: false };
  assert.equal(validateTutorOutput(suggestion, context).ok, false, "a model cannot authorize a worked step");
  assert.equal(validateTutorOutput({ ...suggestion, action: "clarify", reply: "What part are you thinking about?" }, context).ok, true);
  console.info("PASS explicit step and solution requests, refused reveals, and hints without exposing steps");
}

function conversationB() {
  for (const ask of ["I copied `largest = 0`. What is this variable even supposed to remember?", "I don't understand what largest is for. Can you explain?"]) {
    const s = session("greatest-in-list");
    const first = s.say(ask, { draft: "largest = 0" });
    assert.equal(first.reply.action, "explain_concept");
    assert.ok(/greatest value you have seen so far/.test(first.reply.text));
    assert.equal(/zero is (fine|correct|right)|always works/i.test(first.reply.text), false);
    const step = s.say("Please show me one step.");
    assert.equal(step.reply.action, "reveal_step");
    assert.equal(step.reply.steps!.length, 1);
    assert.equal(step.reply.text.includes("real observation"), false, "rationale withheld at first");
    assert.equal(s.state.reveals.steps, 1);
    const all = s.say("show me all the steps");
    assert.equal(all.reply.steps!.length, 3);
    assert.equal(s.state.reveals.full, true);
    assert.deepEqual(s.state.help, ["concept", "step", "full_solution"]);
  }
  console.info("PASS conversation B and a paraphrase: concept teaching, one requested step without its rationale, then all steps on request");
}

function conversationC() {
  const forms = ["I store ‘nothing seen’ at first. On the first integer I store it. After that I replace it whenever a larger integer arrives. I return the stored value.",
    "Nothing stored yet. First number: keep it. Later numbers: swap in if bigger. Return it.",
    "best = None\nfor each x in list:\n    if best is None or x > best:\n        best = x\nreturn best",
    "def greatest(nums):\n    largest = nums[0]\n    for n in nums:\n        if n > largest:\n            largest = n\n    return largest",
    "largest = float('-inf')\nfor n in nums:\n    if n > largest:\n        largest = n\nreturn largest"];
  for (const text of forms) for (const form of [0, 1]) {
    const s = session("greatest-in-list");
    s.state.pack = { taskId: "greatest-in-list", params: { lower: null }, form };
    const d = s.say(text);
    assert.equal(d.solved, true, text);
    assert.equal(d.reply.assessment, "supported");
    assert.equal(s.state.diagnosis, null, "no misconception assigned");
    assert.equal(s.state.observation!.evidence, "demonstrated");
    assert.equal(s.state.followUp.taskId, "earliest-event-time");
  }
  const twice = session("greatest-in-list").say("def greatest(nums):\n    largest = nums[0]\n    for n in nums:\n        if n > largest:\n            largest = n\n    return largest");
  assert.ok(/redundant but harmless/.test(twice.reply.text));
  const sorting = session("greatest-in-list");
  const sorted = sorting.say("def greatest(nums):\n    return sorted(nums)[-1]");
  assert.equal(sorted.solved, false);
  assert.ok(/read once, without sorting/.test(sorted.reply.text) && /not a wrong answer/.test(sorted.reply.text));
  const builtin = session("greatest-in-list").say("return max(nums)");
  assert.ok(/built-in maximum/.test(builtin.reply.text));
  const fold = session("greatest-in-list");
  assert.equal(fold.say("from functools import reduce\nreturn reduce(lambda a, b: a if a > b else b, nums)").solved, true);
  assert.equal(fold.state.observation!.evidence, "bypassed");
  console.info("PASS conversation C in prose, pseudocode and code against both reference forms; redundant comparison credited; sorting gets constraint feedback; reduce completes without assessing the starting-value decision");
}

function unclearAndEmpty() {
  const blank = session("greatest-in-list");
  const stuck = blank.say("I'm stuck");
  assert.equal(stuck.reply.action, "foothold");
  assert.equal(FIX.test(stuck.reply.text) || EDGE.test(stuck.reply.text), false);
  const six = session("greatest-in-list");
  const first = six.say("I got 6.");
  assert.equal(first.reply.action, "clarify");
  const second = six.say("I really don’t know.");
  assert.equal(second.reply.action, "foothold");
  const third = six.say("???");
  assert.equal(third.reply.action, "clarify");
  assert.equal(six.say("no clue honestly").reply.action, "foothold", "never two clarifications in a row");
  console.info("PASS unclear or empty requests: one focused question at most, then a foothold; no mandatory guess");
}

function diagnosis() {
  const s = session("greatest-in-list");
  const wrong = s.say("For [-8, -3] my function returns 0.");
  assert.equal(wrong.reply.action, "verdict");
  assert.ok(/can't tell from the output alone/.test(wrong.reply.text));
  assert.equal(s.state.diagnosis, null, "no error attribution from an output");
  const rule = s.say("largest starts at zero and changes only if the next item is larger.");
  assert.ok(rule.reply.text.includes("[-8, -3]") && /returns 0/.test(rule.reply.text) && /is -3/.test(rule.reply.text));
  const hint = s.say("can I have a hint?");
  assert.equal(hint.reply.action, "foothold");
  assert.equal(FIX.test(hint.reply.text), false, "hint stops before the fix");
  // The same rule is correct when the confirmed problem only allows nonnegative integers.
  const bounded = session("greatest-in-list", { lower: 0 });
  const ok = bounded.say("largest starts at zero and changes only if the next item is larger.");
  assert.equal(ok.solved, true);
  assert.ok(/smallest value this problem allows/.test(ok.reply.text));
  assert.equal(bounded.state.diagnosis, null);
  const right = session("greatest-in-list").say("for [4, 9, 2] I get 9");
  assert.ok(/One correct output can't confirm/.test(right.reply.text));
  assert.equal(right.solved, false);
  console.info("PASS wrong output alone is not attributed; a stated rule is traced on a relevant input; hint stops before the fix; changed bounds withdraw the diagnosis");
}

function transfer() {
  const a = session("earliest-event-time", undefined, "followup");
  const bad = a.say("Start at 0 and replace the stored time only if the new one is earlier. That works for any stream.", { help: "check" });
  assert.equal(bad.reply.action, "compare_cases");
  assert.ok(bad.reply.text.includes("[840, 510, 615]"));
  assert.deepEqual(a.state.attempts.map(x => [x.result, x.assistedBefore, x.afterFeedback]), [["contradicted", false, false]]);
  a.say("it would report 0");
  const fixed = a.say("Keep the first time I see, then replace it whenever an earlier one arrives, because then the stored time is always one that was really observed.", { help: "check" });
  assert.equal(fixed.solved, true);
  assert.deepEqual(a.state.attempts.map(x => [x.result, x.assistedBefore, x.afterFeedback]), [["contradicted", false, false], ["supported", true, true]]);

  const b = session("earliest-event-time", undefined, "followup");
  const sentinel = b.say("Start with 1440, which is later than any allowed time, and keep the earlier of the stored time and each event.", { help: "check" });
  assert.equal(sentinel.solved, true);
  assert.ok(/outside the allowed range/.test(sentinel.reply.text));
  assert.deepEqual(b.state.attempts.map(x => [x.result, x.assistedBefore, x.targetEvidence]), [["supported", false, "demonstrated"]]);

  const c = session("earliest-event-time", undefined, "followup");
  const guess = c.say("510");
  assert.equal(guess.solved, false);
  assert.ok(/single number can't be checked/.test(guess.reply.text));
  assert.equal(c.state.attempts[0]!.result, "insufficient");

  const d = session("earliest-event-time", undefined, "followup");
  const unreasoned = d.say("Start with 1440 and keep the earlier of the stored time and each event.", { help: "check" });
  assert.equal(unreasoned.solved, false);
  assert.ok(/why is 1440 a safe place to start/.test(unreasoned.reply.text));
  assert.equal(d.say("because no allowed time can be 1440 or more").solved, true);

  const e = session("earliest-event-time", undefined, "followup");
  e.say("", { help: "concept" });
  e.say("Keep the first time, replace when an earlier one arrives, since the stored one is always a real observation.", { help: "check" });
  assert.deepEqual(e.state.attempts.map(x => [x.result, x.assistedBefore, x.helpBefore]), [["supported", true, ["concept"]]]);
  console.info("PASS transfer: arbitrary start fails on a positive-only stream, justified 1440 is valid, a bare guess is insufficient, first attempt and practice after feedback stay separate, delivered help is counted");
}

function fading() {
  const task = getTask("earliest-event-time")!;
  let state = initialState();
  state.prior.parentSteps = 1;
  const first = revealSteps(state, task.steps(0), "next", "followup");
  assert.equal(first.help, null);
  assert.equal(first.state.reveals.steps, 0);
  assert.ok(/Try supplying this one yourself first/.test(first.reply.text));
  const second = revealSteps(first.state, task.steps(0), "next", "followup");
  assert.equal(second.help, "step");
  assert.equal(second.state.reveals.steps, 1);
  const third = revealSteps(second.state, task.steps(0), "next", "followup");
  assert.equal(third.help, "step", "steps that were never shown before are not withheld");
  const why = revealSteps(initialState(), task.steps(0), "why", "original", 1);
  assert.equal(why.help, null, "a reason is only available for a revealed step");
  console.info("PASS fading: a step shown on the earlier problem is first handed back to the learner, then shown on a second request");
}

function returning() {
  const printed = "def count_evens(values):\n    count = 0\n    for v in values:\n        if v % 2 == 0:\n            count += 1\n    print(count)";
  const s = session("count-evens");
  const first = s.say("", { draft: printed, help: "check" });
  assert.equal(first.reply.action, "test_method");
  assert.ok(/n = count_evens\(\[2, 5, 8\]\)/.test(first.reply.text) && /Your counting is right/.test(first.reply.text));
  assert.equal(/largest|first number|starting value/i.test(first.reply.text), false, "no initialization exercise because a loop is present");
  assert.equal(s.state.diagnosis!.target, "return-value");
  const predicted = s.say("n would be None");
  assert.equal(predicted.evidence.prediction, "correct");
  const fixed = s.say("", { draft: printed.replace("print(count)", "return count"), help: "check" });
  assert.equal(fixed.solved, true);
  assert.ok(/empty list/.test(fixed.reply.text), "empty input credited");
  assert.equal(s.state.followUp.taskId, "average-for-caller");
  const wrong = session("count-evens").say("def count_evens(values):\n    count = 0\n    for v in values:\n        if v % 2 == 1:\n            count += 1\n    return count", { help: "check" });
  assert.ok(wrong.reply.text.includes("[2, 5, 8]"));
  // A learner on the maximum problem who prints is given the return-value follow-up, not initialization.
  const max = session("greatest-in-list");
  max.say("", { draft: "def greatest(nums):\n    largest = nums[0]\n    for n in nums:\n        if n > largest:\n            largest = n\n    print(largest)", help: "check" });
  assert.equal(max.state.diagnosis!.target, "return-value");
  max.say("it has None");
  max.say("", { draft: "def greatest(nums):\n    largest = nums[0]\n    for n in nums:\n        if n > largest:\n            largest = n\n    return largest", help: "check" });
  assert.equal(max.state.followUp.taskId, "average-for-caller");

  const avg = session("average-for-caller", undefined, "followup");
  assert.equal(avg.say("def average(a, b):\n    return (a + b) / 2", { help: "check" }).solved, true);
  const precedence = session("average-for-caller", undefined, "followup").say("def average(a, b):\n    return a + b / 2", { help: "check" });
  assert.ok(precedence.reply.text.includes("average(80, 90)"));
  const printing = session("average-for-caller", undefined, "followup");
  assert.equal(printing.say("def average(x, y):\n    print((x + y) / 2)", { help: "check" }).reply.action, "test_method");
  assert.equal(printing.state.attempts[0]!.targetEvidence, "not_demonstrated");
  console.info("PASS a second reasoning target: return versus print is traced through a caller, follow-up selection follows the observed target, arithmetic precedence errors are cited with a computed case");
}

function narrowFacts() {
  assert.equal(checkAssignment("largest = 0"), "valid");
  assert.equal(checkAssignment("for = 0"), "reserved");
  assert.equal(checkAssignment("x = foo(bar)"), "unknown");
  assert.equal(checkAssignment("x == 0"), "unknown");
  const s = session("greatest-in-list");
  const sum = s.say("is 7 % 2 equal to 1?", { draft: "largest = 0\nfor n in nums:\n    if n > largest:\n        largest = n" });
  assert.equal(sum.reply.text, "Yes. 7 % 2 is 1.");
  assert.equal(sum.reply.scope, "This calculation only");
  assert.equal(sum.solved || sum.attempt, false, "an arithmetic check never confirms the algorithm");
  assert.equal(s.say("does 3 + 4 * 2 = 14?").reply.text, "No. 3 + 4 * 2 is 11, not 14.");
  const scoped = s.say("Only tell me whether my loop visits every element. Nothing else.");
  assert.equal(scoped.needsModel, "narrow");
  assert.equal(scoped.reply.assessment, "uncertain");
  assert.deepEqual(s.state.attempts, []);
  assert.deepEqual(classify("show me the full solution", "", null), { kind: "reveal", amount: "all", scoped: false });
  assert.deepEqual(classify("why does my code return 0 for [-8, -3]?", "x", null).kind, "attempt");
  console.info("PASS narrow facts: vetted assignment and arithmetic checks stay scoped; unsupported narrow requests are flagged, not guessed");
}

// Found by adversarial probing: wrong code used to be accepted when only its start and comparison were read.
function noFalseVerdicts() {
  const wrong: [string, string][] = [
    ["greatest-in-list", "m = a[0]\nfor x in a:\n    if x > m:\n        m = x\n    return m"],
    ["greatest-in-list", "m = a[0]\nfor x in a:\n    if x > m:\n        pass\nreturn m"],
    ["greatest-in-list", "m = a[0]\nfor x in a:\n    if x > 0:\n        m = x\nreturn m"],
    ["greatest-in-list", "i = 0\nm = a[0]\nwhile i < len(a):\n    if a[i] > m:\n        m = a[i]\nreturn m"],
    ["greatest-in-list", "def f(a):\n    m = a[0]\n    for x in a:\n        if x < m:\n            m = x\n    return m"],
    ["greatest-in-list", "def f(a):\n    m = a[0]\n    for x in a:\n        if m > x:\n            m = x\n    return m"],
    ["greatest-in-list", "m = -999999\nfor x in a:\n    if x > m:\n        m = x\nreturn m"],
    ["greatest-in-list", "best = None\nfor x in a:\n    if x > best:\n        best = x\nreturn best"],
    ["greatest-in-list", "Start with the first number. If the stored number is larger than the next one, replace the stored number with the next one."],
    ["earliest-event-time", "Store the first time and replace it whenever a later time arrives, because it is always observed."],
    ["earliest-event-time", "Start at 1000 and replace when a time is smaller, because 1000 is big."],
    ["count-evens", "def count_evens(values):\n    c = 0\n    for v in values:\n        if v % 2 == 0:\n            c += 1\n        return c"],
    ["count-evens", "def count_evens(values):\n    c = 0\n    for v in values:\n        c += 1\n    return c"],
    ["count-evens", "def count_evens(values):\n    c = 1\n    for v in values:\n        if v % 2 == 0:\n            c += 1\n    return c"],
    ["average-for-caller", "def average(a, b):\n    return (a + b) // 2"],
    ["average-for-caller", "def average(a, b):\n    if a > b:\n        return a\n    return (a + b) / 2"],
  ];
  for (const [taskId, text] of wrong) {
    const d = session(taskId, undefined, taskId === "greatest-in-list" || taskId === "count-evens" ? "original" : "followup").say("", { draft: text, help: "check" });
    assert.equal(d.solved, false, text);
    assert.notEqual(d.reply.assessment, "supported", text);
  }
  const right: [string, string][] = [
    ["greatest-in-list", "def f(a):\n    m = a[0]\n    for i in range(1, len(a)):\n        if a[i] > m:\n            m = a[i]\n    return m"],
    ["greatest-in-list", "def f(a):\n    m = a[0]\n    for x in a[1:]:\n        if m < x:\n            m = x\n    return m"],
    ["greatest-in-list", "best = nums[0]\nfor v in nums:\n    if v >= best: best = v\nreturn best"],
    ["greatest-in-list", "import sys\nm = -sys.maxsize\nfor x in a:\n    if x > m:\n        m = x\nreturn m"],
    ["greatest-in-list", "take first as best, walk the rest, swap when you meet something greater, give back best"],
    ["earliest-event-time", "Start at 1439 since nothing can be later than 1439, and replace when a time is earlier."],
    ["earliest-event-time", "earliest = float('inf')\nfor t in stream:\n    earliest = min(earliest, t)\nreturn earliest"],
    ["count-evens", "def count_evens(values):\n    return len([v for v in values if v % 2 == 0])"],
    ["count-evens", "def count_evens(values):\n    c = 0\n    for v in values:\n        if v % 2 != 0:\n            continue\n        c += 1\n    return c"],
    ["average-for-caller", "def average(a, b):\n    total = a + b\n    return total / 2"],
  ];
  for (const [taskId, text] of right) {
    const d = session(taskId, undefined, taskId === "greatest-in-list" || taskId === "count-evens" ? "original" : "followup").say("", { draft: text, help: "check" });
    assert.notEqual(d.reply.assessment, "contradicted", text);
    if (!d.solved && !/One thing to add/.test(d.reply.text)) assert.equal(d.reply.assessment, "uncertain", text);
  }
  console.info("PASS adversarial probes: wrong attempts are never marked right, right attempts are never marked wrong, and code outside the recognised shapes is reported as not assessed");
}

arithmetic(); templates(); noFalseVerdicts(); trustedChecks(); conversationA(); revealRequests(); conversationB(); conversationC(); unclearAndEmpty(); diagnosis(); transfer(); fading(); returning(); narrowFacts();
console.info("These are rule checks with authored inputs. They are not live inference and not evidence about learners.");
