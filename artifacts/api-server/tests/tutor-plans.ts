import assert from "node:assert/strict";
import { checkPlan, evidenceFloor, planOutputSchema, type Plan } from "../src/lib/tutor/plan";
import {
  gatherEvidence,
  validateTutor,
  evidenceOnly,
  containsCode,
  type TurnContext,
  type TutorOutput,
} from "../src/lib/tutor/turn";
import { variantDefects } from "../src/lib/tutor/followup";
import { planHints, requestsHint } from "../src/lib/tutor/hints";
import { REVIEWED_PLANS } from "../src/lib/tutor/reviewed";
import { EXERCISES, FOLLOW_UPS, exercise } from "./fixtures/exercises";

// Tool-level checks with real executions. The expectations below were worked out by hand,
// independently of the plans' own reference solutions.
type Expect = {
  passes: boolean;
  growth?: "within" | "over" | "unknown";
  ran?: boolean;
};
const EXPECTED: Record<string, Record<string, Expect>> = {
  boundary: {
    midpoint: { passes: false, growth: "within" },
    outward: { passes: true, growth: "over" },
    linear: { passes: true, growth: "over" },
    twoSearches: { passes: true, growth: "within" },
    bisect: { passes: true, growth: "within" },
    syntaxError: { passes: false, ran: false },
  },
  staircase: {
    memo: { passes: true, growth: "within" },
    twoVars: { passes: true, growth: "within" },
    slow: { passes: true, growth: "over" },
    closedDestination: { passes: false },
    noBase: { passes: false },
  },
  campus: {
    visitedForever: { passes: false },
    bestLeft: { passes: true },
    listResult: { passes: true },
  },
  pairs: {
    values: { passes: false },
    reuse: { passes: false },
    quadratic: { passes: true, growth: "over" },
  },
  merge: {
    stopsEarly: { passes: false },
    pairwise: { passes: true, growth: "within" },
  },
  debug: {
    fixed: { passes: true },
    original: { passes: false },
    fragment: { passes: false, ran: false },
  },
  vowels: { lowerOnly: { passes: false } },
};
const out = (over: Partial<TutorOutput>): TutorOutput => ({
  move: "assess",
  text: "Reply.",
  scope: "",
  quote: "",
  show_cases: [],
  run_input: "",
  verdict: "none",
  constraints_met: "not_assessed",
  idea: "not_assessed",
  decision: "",
  decision_basis: "none",
  preference: "none",
  claim_returned: "",
  claim_intended: "",
  ...over,
});

async function checkOutputContracts(example: Plan) {
  const testCase = (args: string, expected: string) => ({ args, expected, source: "derived" as const, purpose: "regression" });
  const mutation = {
    ...example, constraints: [], scaling: null, ambiguity: null,
    entry: { name: "sortRange", params: ["values", "low", "high"], observe_argument: 0 },
    reference: "def sortRange(values, low, high):\n    values[low:high+1] = sorted(values[low:high+1])",
    oracle: "def sortRange(values, low, high):\n    for end in range(high, low, -1):\n        for i in range(low, end):\n            if values[i] > values[i + 1]:\n                values[i], values[i + 1] = values[i + 1], values[i]",
    cases: [
      testCase("([6, 4, 1], 0, 2)", "[1, 4, 6]"),
      testCase("([8, 2, 3, 1, 9], 1, 3)", "[8, 1, 2, 3, 9]"),
      testCase("([2, 2, -1, 2], 0, 3)", "[-1, 2, 2, 2]"),
    ],
  } satisfies Plan;
  const oldCheck = await checkPlan({ ...mutation, entry: { name: "sortRange", params: mutation.entry.params } });
  assert.equal(evidenceFloor(oldCheck).inputs, 0, "the old return-only contract discarded every in-place case");
  const checked = await checkPlan(mutation);
  assert.equal(evidenceFloor(checked).inputs, 3);
  assert.equal((await gatherEvidence("mutation", mutation, checked, mutation.reference)).passed, 3);
  const copy = "def sortRange(values, low, high):\n    return sorted(values[low:high+1])";
  assert.equal((await gatherEvidence("mutation", mutation, checked, copy)).passed, 0);

  const fixture = "class Quantity:\n    def __init__(self, value):\n        self.value = value\n";
  const model = {
    ...example, constraints: [], scaling: null, ambiguity: null,
    entry: { name: "Meter", params: ["quantity"], kind: "class" },
    reference: fixture + "class Meter:\n    def __init__(self, quantity):\n        if not isinstance(quantity, Quantity):\n            raise TypeError('quantity required')\n        self.quantity = quantity\n    def adjusted(self, offset):\n        return self.quantity.value + offset",
    oracle: fixture + "class Meter:\n    def __init__(self, quantity):\n        if isinstance(quantity, Quantity):\n            self.base = quantity.value\n        else:\n            raise TypeError('quantity required')\n    def adjusted(self, offset):\n        return sum([self.base, offset])",
    cases: [
      { ...testCase("(Quantity(3),)", "8"), member: "adjusted", member_args: "(5,)" },
      { ...testCase("(Quantity(3),)", "-2"), member: "adjusted", member_args: "(-5,)" },
      { ...testCase("(0,)", "('TypeError', 'quantity required')"), observe_error: true },
    ],
  } satisfies Plan;
  const classCheck = await checkPlan(model);
  assert.equal(evidenceFloor(classCheck).inputs, 3, "method arguments distinguish cases on the same constructor input");
  assert.equal((await gatherEvidence("class", model, classCheck, model.reference)).passed, 3);
  const incorrect = model.reference.replace("return self.quantity.value + offset", "return self.quantity.value");
  assert.equal((await gatherEvidence("class", model, classCheck, incorrect)).passed, 1);
  const missing = "def other(quantity):\n    return 8";
  assert.equal((await gatherEvidence("class", model, classCheck, missing)).entryFound, false);
}

async function main() {
  const example = exercise("boundary").plan;
  await checkOutputContracts(example);
  const source = [
    { indent: 0, text: "def f(x):" },
    { indent: 1, text: "if x:" },
    { indent: 2, text: "return 1" },
    { indent: 1, text: "return 0" },
  ];
  const wire = {
    ...example, reference: source, oracle: [],
    steps: example.steps.map((step) => ({ ...step, code: source })),
  };
  const restored = planOutputSchema.parse(wire);
  assert.equal(restored.reference, "def f(x):\n    if x:\n        return 1\n    return 0");
  assert.equal(restored.oracle, "");
  assert.equal(restored.steps[0]!.code, restored.reference);
  assert.equal(planOutputSchema.safeParse({ ...wire, reference: [{ indent: 0, text: "a\nb" }] }).success, false);

  const checks = new Map<string, Awaited<ReturnType<typeof checkPlan>>>();
  for (const ex of EXERCISES) {
    const check = await checkPlan(ex.plan);
    checks.set(ex.key, check);
    if (ex.plan.language !== "python") {
      assert.equal(check.executable, false);
      continue;
    }
    assert.equal(
      check.referenceOk,
      true,
      `${ex.key}: the reference passes its cases`,
    );
    assert.deepEqual(
      check.cases
        .filter((c) => c.status !== "verified")
        .map((c) => `${c.id} ${c.note}`),
      [],
      `${ex.key}: every case is confirmed by the reference and the independent implementation`,
    );
    if (ex.plan.scaling)
      assert.equal(
        check.scaling.usable,
        true,
        `${ex.key}: the reference stays within the stated time limit when measured`,
      );
    for (const [name, want] of Object.entries(EXPECTED[ex.key] ?? {})) {
      const e = await gatherEvidence(
        `plan-${ex.key}`,
        ex.plan,
        check,
        ex.drafts[name]!,
      );
      assert.equal(e.ran, want.ran ?? true, `${ex.key}/${name}: ran`);
      if (want.ran === false) continue;
      assert.equal(
        e.passed === e.total,
        want.passes,
        `${ex.key}/${name}: ${e.passed}/${e.total} matched`,
      );
      if (want.growth)
        assert.equal(
          e.growthVerdict,
          want.growth,
          `${ex.key}/${name}: growth ${JSON.stringify(e.growth)}`,
        );
    }
  }
  for (const { plan } of REVIEWED_PLANS) {
    const check = await checkPlan(plan);
    assert.ok(
      check.referenceOk && check.cases.every((c) => c.status === "verified"),
      `${plan.title}: reviewed plan passes its own checks`,
    );
  }

  // A09: one wrong expected value is caught by the independent implementation and cannot grade anyone.
  const boundary = exercise("boundary");
  const wrong: Plan = {
    ...boundary.plan,
    cases: boundary.plan.cases.map((c, i) =>
      i === 4 ? { ...c, expected: "(0, 2)" } : c,
    ),
  };
  const wrongCheck = await checkPlan(wrong);
  assert.equal(wrongCheck.cases[4]!.status, "conflict");
  assert.equal(
    wrongCheck.referenceOk,
    true,
    "the reference is not blamed for a wrong expected value",
  );
  const correctWork = await gatherEvidence(
    "plan-wrong",
    wrong,
    wrongCheck,
    boundary.drafts.twoSearches!,
  );
  assert.equal(
    correctWork.passed,
    correctWork.total,
    "a correct solution is not marked down by the faulty case",
  );
  assert.equal(
    correctWork.results.some((r) => r.id === "c5"),
    false,
  );
  // A reference that contradicts the assignment's own example is not used at all.
  const badRef = await checkPlan({
    ...boundary.plan,
    reference: boundary.drafts.midpoint!,
  });
  assert.equal(badRef.referenceOk, false);

  // D02/D09: what the evidence says about specific drafts.
  const bCheck = checks.get("boundary")!;
  const mid = await gatherEvidence(
    "plan-boundary",
    boundary.plan,
    bCheck,
    boundary.drafts.midpoint!,
  );
  assert.ok(
    mid.failing.some((f) => f.id === "c5" && f.returned !== "(0, 3)"),
    "the arbitrary-midpoint method fails when every entry matches",
  );
  const debug = exercise("debug"),
    dCheck = checks.get("debug")!;
  const printing = await gatherEvidence(
    "plan-debug",
    debug.plan,
    dCheck,
    "def last_negative(values):\n    found = -1\n    for i in range(len(values)):\n        if values[i] < 0:\n            found = i\n    print(found)\n",
  );
  assert.ok(
    printing.results.every((r) => r.returnedNone) &&
      printing.results[0]!.printed === "3\n",
    "printing the answer is distinguished from returning it",
  );
  const fragment = await gatherEvidence(
    "plan-debug",
    debug.plan,
    dCheck,
    debug.drafts.fragment!,
  );
  assert.match(
    fragment.reason ?? "",
    /error before any function|No callable function/,
  );

  // Validation: the model proposes, real evidence decides.
  const linear = await gatherEvidence(
    "plan-boundary",
    boundary.plan,
    bCheck,
    boundary.drafts.linear!,
  );
  const two = await gatherEvidence(
    "plan-boundary",
    boundary.plan,
    bCheck,
    boundary.drafts.twoSearches!,
  );
  const ctx = (
    evidence: typeof mid,
    draft: string,
    over: Partial<TurnContext> = {},
  ): TurnContext => ({
    plan: boundary.plan,
    check: bCheck,
    dependable: true,
    evidence,
    action: "check",
    draft,
    message: "",
    selection: "",
    problem: boundary.text,
    stepsShown: 0,
    fullShown: false,
    noCode: false,
    followUp: false,
    lastMove: null,
    hasPendingPrediction: false,
    ...over,
  });
  const coinContext = ctx(mid, "", {
    evidence: null, action: "hint",
    check: { ...bCheck, cases: [
      { ...bCheck.cases[0]!, id: "zero", status: "verified", args: "([1,2],0)", source: "statement", purpose: "zero target base case" },
      { ...bCheck.cases[0]!, id: "several", status: "verified", args: "([1,2],4)", source: "derived", purpose: "several ways to make the target" },
    ] },
  });
  const hintRequests: [string, boolean][] = [
    ["Give me one concrete pair of inputs to trace.", true],
    ["Can you suggest a small example for me to try?", true],
    ["Give me one concrete next thing to try. Don't tell me which change to make.", true],
    ["What’s one thing I could try next on this equation? Leave the choice of method to me.", true],
    ["Point me to one doable step without solving it.", true],
    ["Suggest a specific action for me to test on this draft.", true],
    ["Give me one case to try but no hints.", false],
    ["Point me to a small next step. Only answer whether the syntax is valid.", false],
    ["Show me the full solution to try.", false],
    ["Show me the next worked step.", false],
    ["What should I do next?", false],
  ];
  for (const [message, expected] of hintRequests) assert.equal(requestsHint("ask", message), expected, message);
  assert.equal(requestsHint("hint", ""), true);
  assert.equal(requestsHint("check", "Give me one concrete next thing to try."), false);
  const shortHintContext = ctx(mid, "", { action: "ask", noCode: true });
  const shortHint = { move: "hint", text: "Try one item by hand. What result should you see?" };
  assert.equal(validateTutor(shortHint, shortHintContext).ok, true);
  assert.equal(validateTutor({ ...shortHint, verdict: "solved" }, shortHintContext).ok, false);
  assert.equal(validateTutor(shortHint, ctx(mid, "")).ok, false);
  assert.match(planHints(coinContext, [])[0]!.text, /\[1,2\],4/, "first hints prefer a decision over a stated base case");
  const reasons = (raw: unknown, c: TurnContext) => {
    const v = validateTutor(raw, c);
    return v.ok ? [] : v.reasons;
  };
  assert.deepEqual(
    reasons(
      out({ verdict: "solved", constraints_met: "yes" }),
      ctx(mid, boundary.drafts.midpoint!),
    ),
    ["solved_contradicts_run"],
    "a wrong solution cannot be accepted",
  );
  assert.ok(
    reasons(
      out({ verdict: "solved", constraints_met: "yes" }),
      ctx(linear, boundary.drafts.linear!),
    ).includes("solved_contradicts_measurement"),
    "correct outputs do not meet a time limit the measurement shows is exceeded",
  );
  assert.deepEqual(
    reasons(
      out({
        verdict: "not_yet",
        constraints_met: "no",
        text: "This is not logarithmic.",
      }),
      ctx(two, boundary.drafts.twoSearches!),
    ),
    ["constraint_claim_contradicts_measurement"],
    "a valid alternative cannot be rejected against the measurement",
  );
  assert.deepEqual(
    reasons(
      out({
        verdict: "not_yet",
        idea: "shown",
        text: "This differs from the expected solution.",
      }),
      ctx(two, boundary.drafts.twoSearches!),
    ),
    ["rejection_without_evidence"],
    "reference mismatch is not grounds for rejection",
  );
  const accepted = validateTutor(
    out({ verdict: "solved", constraints_met: "yes", idea: "shown" }),
    ctx(two, boundary.drafts.twoSearches!),
  );
  assert.ok(
    accepted.ok && accepted.solved && accepted.assessment?.basis === "executed",
  );
  const slowOk = validateTutor(
    out({
      verdict: "not_yet",
      constraints_met: "no",
      text: "The positions are right on every checked input, but walking over equal entries is linear.",
    }),
    ctx(linear, boundary.drafts.linear!),
  );
  assert.ok(
    slowOk.ok &&
      slowOk.assessment?.output === "passed" &&
      slowOk.assessment.constraints === "not_met" &&
      slowOk.assessment.constraintsBasis === "measured",
  );
  const syntaxOnly = validateTutor(
    out({
      move: "answer",
      text: "Yes, that line is valid Python.",
      show_cases: ["c5"],
    }),
    ctx(mid, boundary.drafts.midpoint!, { action: "ask" }),
  );
  assert.ok(
    syntaxOnly.ok && syntaxOnly.cases.length === 0,
    "a syntax answer cannot carry a counterexample: the case is dropped and the answer kept",
  );
  assert.deepEqual(
    reasons(
      out({
        move: "predict",
        text: "What does your code give here?",
        show_cases: ["c2"],
      }),
      ctx(mid, boundary.drafts.midpoint!, { action: "ask" }),
    ),
    ["prediction_without_failing_case"],
  );
  const predict = validateTutor(
    out({
      move: "predict",
      text: "What does your code give here?",
      show_cases: ["c5"],
    }),
    ctx(mid, boundary.drafts.midpoint!, { action: "ask" }),
  );
  assert.ok(
    predict.ok &&
      predict.cases[0]!.outcome === "hidden" &&
      predict.cases[0]!.returned === null,
    "a prediction shows the input only",
  );
  assert.ok(
    reasons(
      out({ move: "hint", text: "Add this check:\n    if first == len(values) or values[first] != target:" }),
      ctx(mid, boundary.drafts.midpoint!, { action: "hint" }),
    ).includes("reference_disclosed"),
    "a hint cannot carry a line of the private reference",
  );
  assert.deepEqual(
    reasons(
      out({ move: "hint", text: "Try writing `lo = mid + 1` there." }),
      ctx(mid, boundary.drafts.midpoint!, { action: "hint", noCode: true }),
    ),
    ["code_against_preference"],
  );
  assert.deepEqual(
    reasons(
      out({
        move: "assess",
        text: "Your function returns (2, 5) for that list.",
        verdict: "not_yet",
      }),
      ctx(mid, boundary.drafts.midpoint!),
    ),
    ["unsupported_result"],
    "an output that no run produced is rejected",
  );
  assert.deepEqual(
    reasons(
      out({ move: "assess", text: "Fine.", quote: "while lo < hi and done" }),
      ctx(mid, boundary.drafts.midpoint!),
    ),
    ["non_exact_quote"],
  );
  assert.deepEqual(
    reasons(
      out({ move: "show_step", text: "" }),
      ctx(mid, boundary.drafts.midpoint!, { action: "hint" }),
    ),
    ["schema"],
    "a hint request never turns into a worked step",
  );
  assert.deepEqual(
    reasons(
      out({ move: "ask", text: "Which part?" }),
      ctx(mid, boundary.drafts.midpoint!, { action: "ask", lastMove: "ask" }),
    ),
    ["repeated_question"],
  );
  assert.deepEqual(
    reasons(
      out({
        move: "hint",
        text: "Search for the first position whose value is not less than the target, halving the range each time, because the answer is at mid or to its left.",
      }),
      ctx(mid, boundary.drafts.midpoint!, { action: "hint" }),
    ),
    ["hint_restates_step"],
  );
  assert.deepEqual(
    reasons(
      out({ verdict: "solved" }),
      ctx(two, boundary.drafts.twoSearches!, { dependable: false }),
    ),
    ["verdict_without_dependable_plan"],
  );
  assert.equal(
    containsCode("Think about what the middle entry tells you."),
    false,
  );

  // With no usable model reply, a check still reports exactly what the run showed and nothing more.
  const only = evidenceOnly(ctx(mid, boundary.drafts.midpoint!));
  assert.ok(
    only &&
      only.assessment.verdict === "none" &&
      only.cases.length === 1 &&
      only.cases[0]!.outcome === "mismatch",
  );
  assert.equal(
    evidenceOnly(ctx(mid, boundary.drafts.midpoint!, { action: "ask" })),
    null,
    "a question gets no evidence dump",
  );
  // Every checked input passing, with the stated time limit measured, is accepted without model prose.
  const allPass = evidenceOnly(ctx(two, boundary.drafts.twoSearches!));
  assert.ok(
    allPass &&
      allPass.assessment.verdict === "solved" &&
      allPass.assessment.constraints === "met" &&
      allPass.assessment.constraintsBasis === "measured",
    "passing runs with every stated requirement covered are accepted",
  );
  // A stated requirement that running code cannot show keeps acceptance back and is named.
  const ruled = evidenceOnly(ctx(two, boundary.drafts.twoSearches!, {
    plan: { ...boundary.plan, constraints: [...boundary.plan.constraints,
      { text: "Do not import any module.", kind: "rule", source: "stated", bound: "none" }] },
  }));
  assert.ok(
    ruled && ruled.assessment.verdict === "none" && /Do not import any module/.test(ruled.text) && /not judged/.test(ruled.text),
    "an unchecked stated requirement is not accepted on passing runs alone",
  );
  assert.equal(
    evidenceOnly(ctx(two, boundary.drafts.twoSearches!, { dependable: false }), true)?.assessment.verdict,
    "none",
    "a plan below the evidence floor gives no verdict",
  );

  // E02: defective follow-up proposals are caught before a student sees them.
  const original = { text: boundary.text, plan: boundary.plan },
    target = boundary.plan.decisions[0]!;
  assert.deepEqual(
    (await variantDefects(FOLLOW_UPS.good, original, target)).defects,
    [],
  );
  assert.ok(
    (
      await variantDefects(FOLLOW_UPS.giveaway, original, target)
    ).defects.includes("giveaway_title"),
  );
  assert.ok(
    (
      await variantDefects(FOLLOW_UPS.contradictory, original, target)
    ).defects.includes("contradictory_expected_answer"),
  );
  const cosmetic = (await variantDefects(FOLLOW_UPS.cosmetic, original, target))
    .defects;
  assert.ok(
    cosmetic.includes("cosmetic_change") &&
      cosmetic.includes("original_solution_still_works"),
    `a number swap is rejected: ${cosmetic}`,
  );
  assert.ok(
    (
      await variantDefects(FOLLOW_UPS.prerequisite, original, target)
    ).defects.includes("needs_untaught_knowledge"),
  );
  assert.ok(
    (
      await variantDefects(FOLLOW_UPS.weakShortcut, original, target)
    ).defects.includes("shortcut_not_resisted"),
  );

  // Shareable tournament tie-break regression: a stated tie-break requirement with no verifying
  // case must be flagged as unchecked instead of falsely accepting a buggy tie-break draft, and
  // once covered by a tie-break case the buggy draft fails while the correct draft is accepted.
  const tournamentText =
    "Write tally(rows) that takes match lines 'TeamA;TeamB;win|loss|draw' and returns ranked (team, points) tuples. Win = 3 pts, draw = 1 pt, loss = 0 pts. Sort by points descending; tied teams must be ordered alphabetically by team name.";
  const tournamentRef = `def tally(rows):
    pts = {}
    for row in rows:
        a, b, res = row.split(";")
        pts.setdefault(a, 0)
        pts.setdefault(b, 0)
        if res == "win":
            pts[a] += 3
        elif res == "loss":
            pts[b] += 3
        elif res == "draw":
            pts[a] += 1
            pts[b] += 1
    return sorted(pts.items(), key=lambda kv: (-kv[1], kv[0]))
`;
  const tournamentOracle = `def tally(rows):
    scores = {}
    for line in rows:
        home, away, outcome = line.split(";")
        for t in (home, away):
            if t not in scores:
                scores[t] = 0
        if outcome == "win":
            scores[home] += 3
        elif outcome == "loss":
            scores[away] += 3
        else:
            scores[home] += 1
            scores[away] += 1
    items = list(scores.items())
    items.sort(key=lambda pair: pair[0])
    items.sort(key=lambda pair: pair[1], reverse=True)
    return items
`;
  const buggyTieDraft = `def tally(rows):
    pts = {}
    for row in rows:
        a, b, res = row.split(";")
        pts.setdefault(a, 0)
        pts.setdefault(b, 0)
        if res == "win":
            pts[a] += 3
        elif res == "loss":
            pts[b] += 3
        elif res == "draw":
            pts[a] += 1
            pts[b] += 1
    return sorted(pts.items(), key=lambda kv: (-kv[1], kv[0]), reverse=False) if False else sorted(pts.items(), key=lambda kv: kv[1], reverse=True)
`;
  const baseTournamentPlan: Plan = {
    title: "Tournament standings",
    language: "python",
    stated_language: "Python",
    summary: "Tally match outcomes into ranked (team, points) tuples.",
    constraints: [
      { text: "Win = 3 pts, draw = 1 pt, loss = 0 pts, sorted by points descending.", kind: "output", source: "stated", bound: "none" },
      { text: "Tied teams must be ordered alphabetically by team name.", kind: "output", source: "stated", bound: "none" },
    ],
    ambiguity: null,
    entry: { name: "tally", params: ["rows"] },
    reference: tournamentRef,
    oracle: tournamentOracle,
    alternatives: [],
    cases: [
      { args: "([],)", expected: "[]", source: "derived", purpose: "empty input", tests_constraints: [1] },
      { args: "(['Alpha;Beta;win'],)", expected: "[('Alpha', 3), ('Beta', 0)]", source: "derived", purpose: "single win", tests_constraints: [1] },
      { args: "(['Alpha;Beta;win', 'Beta;Gamma;win'],)", expected: "[('Alpha', 3), ('Beta', 3), ('Gamma', 0)]", source: "derived", purpose: "alpha already before beta", tests_constraints: [1] },
    ],
    compare: "sequence",
    scaling: null,
    concept: { name: "Composite sort keys", explanation: "Sort by primary key then secondary key." },
    footholds: ["Try tracing two teams with equal points."],
    steps: [{ action: "Accumulate points and sort by (-points, name).", code: tournamentRef, why: "Negative points sort descending while name sorts ascending.", contains_answer: true }],
    decisions: [{ id: "tie-break-order", name: "ordering tied teams alphabetically", description: "Sort by descending points then ascending team name." }],
  };
  const weakTournamentCheck = await checkPlan(baseTournamentPlan, tournamentText);
  assert.deepEqual(
    weakTournamentCheck.requirementCoverage?.missing,
    ["Tied teams must be ordered alphabetically by team name."],
    "a plan without a case covering the stated tie-break rule flags it as uncovered",
  );
  const buggyOnWeak = await gatherEvidence("plan-tournament-weak", baseTournamentPlan, weakTournamentCheck, buggyTieDraft);
  assert.equal(buggyOnWeak.passed, buggyOnWeak.total, "reproduces the miss: buggy tie-break matches all weak cases");
  const weakVerdict = evidenceOnly({
    plan: baseTournamentPlan, check: weakTournamentCheck, dependable: true, evidence: buggyOnWeak,
    action: "check", draft: buggyTieDraft, message: "", selection: "", problem: tournamentText,
    stepsShown: 0, fullShown: false, noCode: false, followUp: false, lastMove: null, hasPendingPrediction: false,
  });
  assert.ok(
    weakVerdict && weakVerdict.assessment.verdict === "none" && /Tied teams must be ordered alphabetically/.test(weakVerdict.text),
    "uncovered tie-break requirement prevents false acceptance and names what remains unchecked",
  );
  const coveredTournamentPlan: Plan = {
    ...baseTournamentPlan,
    cases: [
      ...baseTournamentPlan.cases,
      { args: "(['Zebra;Alpha;draw'],)", expected: "[('Alpha', 1), ('Zebra', 1)]", source: "derived", purpose: "tied teams in reverse alphabetical input order", tests_constraints: [1, 2] },
    ],
  };
  const coveredCheck = await checkPlan(coveredTournamentPlan, tournamentText);
  assert.deepEqual(coveredCheck.requirementCoverage?.missing, [], "adding the tie-break case covers all stated requirements");
  const buggyOnCovered = await gatherEvidence("plan-tournament-covered", coveredTournamentPlan, coveredCheck, buggyTieDraft);
  assert.ok(buggyOnCovered.passed < buggyOnCovered.total, "buggy tie-break draft now fails on the tie-break case");
  const goodOnCovered = await gatherEvidence("plan-tournament-covered", coveredTournamentPlan, coveredCheck, tournamentRef);
  const goodVerdict = evidenceOnly({
    plan: coveredTournamentPlan, check: coveredCheck, dependable: true, evidence: goodOnCovered,
    action: "check", draft: tournamentRef, message: "", selection: "", problem: tournamentText,
    stepsShown: 0, fullShown: false, noCode: false, followUp: false, lastMove: null, hasPendingPrediction: false,
  });
  assert.equal(goodVerdict?.assessment.verdict, "solved", "correct tie-break draft is accepted once all stated rules are covered");

  console.log("tutor plan, evidence, validation and follow-up checks passed");
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
