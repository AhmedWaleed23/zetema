import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { seedExamples } from "../src/lib/seed";
import {
  StartTutorSessionResponse,
  GetLearningRecordResponse,
} from "@workspace/api-zod";
import { AppError } from "../src/lib/openrouter";
import { confirmSubmission } from "../src/lib/problem-service";
import { getPlan, planKey, storeSharedPlan, waitForPlan } from "../src/lib/tutor/plan";
import { REVIEWED_PLANS } from "../src/lib/tutor/reviewed";
import {
  startSession,
  getSession,
  saveDraft,
  retryPlan,
  updateProblem,
  submitTurn,
  turnDraft,
  startFollowUp,
  learningRecord,
  disputeRecord,
  type Action,
  type Selection,
} from "../src/lib/tutor/service";
import { exercise, FOLLOW_UPS } from "./fixtures/exercises";
import { followJsonSchema, followSchema } from "../src/lib/tutor/followup";
import { evidenceOnly, validateTutor, type TurnContext } from "../src/lib/tutor/turn";
import { STAMP_CARD, TANK_FOLLOW_UP, WARM_SPELL } from "./fixtures/shipping";
import {
  scriptedFollowUp,
  scriptedPlan,
  scriptedTutor,
} from "./fixtures/scripted-model";

// Service checks against the development database with a replaced provider and the real code runner.
// Every model reply here is scripted; every run result is a real execution. None of this is live inference.
const run = `tutor-check-${randomUUID()}`;
const learners: string[] = [];
type Handler = (data: any) => unknown;
const handlers: { plan?: Handler; tutor?: Handler; follow?: Handler; hintReview?: Handler; clarification?: Handler; repair?: Handler; hintRevision?: Handler; followRepair?: Handler } = {};
const calls = { plan: 0, tutor: 0, follow: 0, hintReview: 0, clarification: 0, repair: 0, hintRevision: 0, followRepair: 0 };
const tutorPayloads: any[] = [];
const nativeFetch = globalThis.fetch;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function installProvider() {
  process.env.OPENROUTER_API_KEY = "fixture-placeholder-not-a-key";
  process.env.OPENROUTER_MODEL = `${run}:free`;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith("https://openrouter.ai/"))
      return nativeFetch(input, init);
    if (url.endsWith("/models"))
      return Response.json({
        data: [
          {
            id: `${run}:free`,
            pricing: { prompt: "0", completion: "0" },
            supported_parameters: ["response_format", "structured_outputs"],
            architecture: { input_modalities: ["text"] },
          },
        ],
      });
    if (url.endsWith("/key"))
      return Response.json({
        data: { free_model_daily_requests: { remaining: 40 } },
      });
    const body = JSON.parse(String(init?.body)),
      system = String(body.messages[0].content);
    const data = JSON.parse(body.messages[1].content).untrusted_data;
    const kind = system.startsWith("You prepare a private teaching plan")
      ? "plan"
      : system.startsWith("You write one turn for a tutor")
        ? "tutor"
        : system.startsWith("You propose one follow-up")
          ? "follow"
          : system.startsWith("You review a proposed tutoring hint") ? "hintReview"
            : system.startsWith("Review whether an assistant needs to interrupt") ? "clarification"
              : system.startsWith("Repair the generated Python checks") ? "repair"
                : system.startsWith("You repair the private code and checks") ? "followRepair"
                : system.startsWith("Revise a tutoring hint") ? "hintRevision" : null;
    if (!kind) throw new Error(`unexpected prompt: ${system.slice(0, 40)}`);
    calls[kind]++;
    if (kind === "tutor") tutorPayloads.push(data);
    const fallback =
      kind === "plan"
        ? scriptedPlan(String(data.confirmed_problem))
        : kind === "tutor"
          ? scriptedTutor(data)
          : kind === "hintReview"
            ? { verdict: "useful", tactic: "prediction", learner_still_decides: "which change to make" }
            : kind === "clarification" ? { verdict: "missing_requirement" }
              : kind === "repair" || kind === "hintRevision" || kind === "followRepair" ? {} : scriptedFollowUp(data);
    const output = await (handlers[kind] ? handlers[kind]!(data) : fallback);
    if (output instanceof Response) return output;
    if (typeof output === "string")
      return Response.json({
        model: `${run}:free`,
        choices: [{ finish_reason: "stop", message: { content: output } }],
        usage: { cost: 0 },
      });
    return Response.json({
      model: `${run}:free`,
      choices: [
        { finish_reason: "stop", message: { content: JSON.stringify(output) } },
      ],
      usage: { cost: 0, total_tokens: 10 },
    });
  };
}
async function learner() {
  const id = `${run}-${learners.length}`;
  learners.push(id);
  await pool.query(
    "INSERT INTO learners(id,name) VALUES($1,'Isolated verification fixture')",
    [id],
  );
  return id;
}
const freeBudget = (owner: string) =>
  pool.query("DELETE FROM inference_requests WHERE author_id=$1", [owner]);
type Session = Awaited<ReturnType<typeof getSession>>;
async function open(owner: string, key: string) {
  const submission = await confirmSubmission(owner, exercise(key).text);
  await freeBudget(owner);
  return ready(
    owner,
    (await startSession(owner, { submissionId: submission.id })).id,
  );
}
async function ready(owner: string, id: string): Promise<Session> {
  for (let i = 0; i < 240; i++) {
    const s = await getSession(owner, id);
    if (s.plan.status !== "preparing") return s;
    await pause(250);
  }
  throw new Error("plan never left preparing");
}
async function act(
  owner: string,
  s: Session,
  action: Action,
  extra: {
    draft?: string;
    message?: string;
    selection?: Selection;
    input?: string;
    turnId?: string;
    stepIndex?: number;
    keepBudget?: boolean;
  } = {},
) {
  if (!extra.keepBudget) await freeBudget(owner);
  return submitTurn(owner, s.id, {
    turnId: extra.turnId ?? randomUUID(),
    revision: s.revision,
    draft: extra.draft ?? s.draft,
    action,
    message: extra.message ?? "",
    selection: extra.selection ?? null,
    input: extra.input ?? "",
    stepIndex: extra.stepIndex ?? null,
  });
}
const last = (s: Session) => s.turns[s.turns.length - 1]!;
const wire = (s: unknown) => JSON.stringify(StartTutorSessionResponse.parse(s));
const is409 = (e: unknown) => e instanceof AppError && e.status === 409;

async function intake() {
  const a = await learner(),
    before = calls.plan,
    boundary = exercise("boundary");
  const submission = await confirmSubmission(a, boundary.text);
  const [first, second] = await Promise.all([
    startSession(a, { submissionId: submission.id }),
    startSession(a, { submissionId: submission.id }),
  ]);
  assert.equal(first.id, second.id, "a double submit opens one workspace");
  assert.equal(first.turns.length, 0);
  let s = await ready(a, first.id);
  await getSession(a, first.id);
  assert.equal(
    calls.plan - before,
    1,
    "A01/A07: the plan is prepared exactly once, by the model, without being asked",
  );
  assert.equal(s.plan.status, "ready");
  assert.equal(s.plan.checkedCases, 10);
  assert.equal(
    s.plan.runTemplate,
    "first_last([1, 3, 3, 3, 9], 3)",
    "only the assignment's own example is offered as a run input",
  );
  const hidden = [
    /lower\(target/,
    /hi = mid/,
    /keep-searching/,
    /continuing past a match/,
    /\[2, 2, 2, 2\]/,
    /Walking over equal/,
    /halving the range/,
  ];
  for (const re of hidden)
    assert.equal(re.test(wire(s)), false, `A10: ${re} stays private`);
  assert.equal(s.steps.shown.length, 0);

  // A06: a question sent while the plan is still being prepared is answered once, against the draft it came with.
  const b = await learner();
  handlers.plan = async (data) => {
    await pause(2500);
    return scriptedPlan(String(data.confirmed_problem));
  };
  const slow = await startSession(b, {
    submissionId: (await confirmSubmission(b, boundary.text)).id,
  });
  assert.equal(slow.plan.status, "preparing");
  const asked = await act(b, slow, "ask", {
    draft: "# thinking",
    message: "What does occurrence mean?",
  });
  handlers.plan = undefined;
  assert.equal(asked.turns.length, 1);
  assert.equal(last(asked).status, "delivered");
  assert.equal(last(asked).reply?.kind, "explain");
  assert.equal(last(asked).revision, 1);
  assert.equal(asked.plan.status, "ready");
  assert.match(last(asked).reply!.text, /banana/);
  assert.equal(
    /halving|lower\(/.test(wire(asked)),
    false,
    "C02: the meaning of a term is explained without the algorithm",
  );

  // A08: a correction made while the first version is still preparing governs the session; the older run cannot overwrite it.
  const c = await learner();
  handlers.plan = async (data) => {
    const text = String(data.confirmed_problem);
    if (/count_ways/.test(text)) await pause(3000);
    return scriptedPlan(text);
  };
  const v1 = await startSession(c, {
    submissionId: (await confirmSubmission(c, exercise("staircase").text)).id,
  });
  await freeBudget(c);
  const corrected = await ready(
    c,
    (await updateProblem(c, v1.id, { text: exercise("pairs").text })).id,
  );
  assert.equal(corrected.problem.version, 2);
  assert.equal(corrected.plan.title, exercise("pairs").plan.title);
  await waitForPlan(await getPlan(c, planKey(exercise("staircase").text)), 60_000);
  handlers.plan = undefined;
  const settled = await getSession(c, v1.id);
  assert.equal(
    settled.plan.title,
    exercise("pairs").plan.title,
    "the slow plan for the earlier wording did not replace the corrected one",
  );
  assert.equal(
    settled.turns.some((t) => t.kind === "version"),
    true,
  );
  const { rows } = await pool.query(
    "SELECT status FROM tutor_plans WHERE owner_id=$1 AND key=$2",
    [c, planKey(exercise("staircase").text)],
  );
  assert.equal(
    rows[0].status,
    "ready",
    "the earlier version's plan is kept under its own key",
  );

  // A05: one open question; vocabulary still answered; no verdict until it is settled.
  const d = await learner();
  let amb = await open(d, "ambiguous");
  assert.equal(amb.plan.status, "needs_clarification");
  assert.match(amb.plan.question ?? "", /even number of entries/);
  amb = await act(d, amb, "check", {
    draft: exercise("ambiguous").drafts.left!,
  });
  assert.notEqual(
    last(amb).reply?.assessment?.verdict,
    "solved",
    "no verdict while the task is ambiguous",
  );
  assert.equal(amb.stage, "working");
  await freeBudget(d);
  amb = await ready(
    d,
    (await updateProblem(d, amb.id, { clarification: "the left one" })).id,
  );
  assert.equal(amb.plan.status, "ready");
  amb = await act(d, amb, "check");
  assert.equal(last(amb).reply?.assessment?.verdict, "solved");
  assert.equal(
    last(amb).reply?.assessment?.total,
    5,
    "the clarified version is checked on its own cases",
  );
}

async function falseClarification() {
  const owner = await learner();
  const original = exercise("boundary");
  const before = calls.clarification;
  handlers.plan = () => ({
    ...original.plan,
    ambiguity: { question: "What does the specified output represent?", why: "The statement already describes it." },
  });
  handlers.clarification = () => ({ verdict: "already_specified_or_irrelevant" });
  try {
    const submission = await confirmSubmission(owner, `${original.text}\nUse the output as described above.`);
    const session = await ready(owner, (await startSession(owner, { submissionId: submission.id })).id);
    assert.equal(calls.clarification - before, 1);
    assert.equal(session.plan.status, "ready");
    assert.equal(session.plan.question, null);
    assert.equal(session.plan.canCheck, true);
  } finally {
    delete handlers.plan;
    delete handlers.clarification;
  }
}

async function classScenarioRepair() {
  const owner = await learner();
  const reference = `class Meter:
    def __init__(self, start): self.level = start
    def add(self, amount): self.level += amount
    def __str__(self): return str(self.level)`;
  const oracle = `class Meter:
    def __init__(self, start): self.moves = [start]
    def add(self, amount): self.moves.append(amount)
    def __str__(self): return str(sum(self.moves))`;
  const required_operations = ["Meter", "add", "__str__"];
  const cases = [1, 2, 5].map((start) => ({
    source: "derived", purpose: "Check the updated value",
    scenario: { setup: [`m = Meter(${start})`, "m.add(3)"], observe: "str(m)",
      expectation: { kind: "text", value: String(start + 3) } },
  }));
  const plan = { ...exercise("boundary").plan, constraints: [], scaling: null,
    entry: { name: "Meter", kind: "class", params: ["start"] }, reference, oracle,
    required_operations, cases: cases.slice(0, 1) };
  handlers.plan = () => plan;
  handlers.repair = () => ({ cases, required_operations });
  const before = calls.repair;
  try {
    const submission = await confirmSubmission(owner, "Implement Meter(start), add(amount) and __str__ for the current level.");
    const session = await ready(owner, (await startSession(owner, { submissionId: submission.id })).id);
    assert.equal(calls.repair - before, 1);
    assert.equal(session.plan.status, "ready");
    assert.equal(session.plan.checkedCases, 3);
    assert.equal(session.plan.canCheck, true);

    handlers.plan = () => ({ ...plan, missing_starter: ["BaseMeter"], cases: [] });
    const dependentOwner = await learner();
    const dependent = await confirmSubmission(dependentOwner, "Implement Meter(start) by extending the BaseMeter shown in class.");
    const pending = await ready(dependentOwner, (await startSession(dependentOwner, { submissionId: dependent.id })).id);
    assert.equal(calls.repair - before, 1, "missing starter code does not trigger speculative repair");
    assert.equal(pending.plan.status, "needs_clarification");
    assert.match(pending.plan.question ?? "", /BaseMeter/);
    assert.equal(pending.plan.stepsAvailable, false);
    const turnCount = calls.tutor;
    const checked = await act(dependentOwner, pending, "check", { draft: reference, keepBudget: true });
    assert.equal(calls.tutor, turnCount, "checking with zero verified tests spends no model request");
    assert.equal(last(checked).reply?.assessment?.verdict, "none");
    assert.match(last(checked).reply?.text ?? "", /No test inputs could be verified/);

    const retryOwner = await learner();
    handlers.plan = () => ({ ...plan, required_operations: [...required_operations, "reset"] });
    handlers.repair = () => ({ cases: [], required_operations });
    const retrySubmission = await confirmSubmission(retryOwner, "Implement Meter(start), add(amount), reset() and __str__ for the current level.");
    const limited = await ready(retryOwner, (await startSession(retryOwner, { submissionId: retrySubmission.id })).id);
    assert.equal(limited.plan.status, "limited");
    assert.equal(limited.plan.checkedCases, 1);
    await freeBudget(retryOwner);
    handlers.plan = () => ({ ...plan, cases: [] });
    const retried = await ready(retryOwner, (await retryPlan(retryOwner, limited.id)).id);
    assert.equal(retried.plan.status, "limited");
    assert.equal(retried.plan.checkedCases, 1, "a weaker retry cannot erase usable evidence");
  } finally {
    delete handlers.plan;
    delete handlers.repair;
  }
}

async function recoverLimitedPlan() {
  const owner = await learner();
  const ex = exercise("boundary");
  handlers.plan = () => ({ ...ex.plan, cases: Array(3).fill(ex.plan.cases[0]) });
  let s: Session;
  try {
    s = await open(owner, "boundary");
  } finally {
    handlers.plan = undefined;
  }
  assert.equal(s.plan.status, "limited");
  assert.equal(s.plan.canCheck, false);
  assert.equal(s.plan.checkedCases, 1);
  assert.equal(s.plan.retryable, true);
  s = await saveDraft(owner, s.id, "# my work", s.revision);
  await freeBudget(owner);
  const callsBefore = calls.plan;
  await Promise.all([retryPlan(owner, s.id), retryPlan(owner, s.id)]);
  s = await ready(owner, s.id);
  assert.equal(s.plan.status, "ready");
  assert.ok(s.plan.canCheck);
  assert.equal(s.draft, "# my work");
  assert.equal(calls.plan, callsBefore + 1, "two retry clicks share one preparation");
  await retryPlan(owner, s.id);
  assert.equal(calls.plan, callsBefore + 1, "a checked plan is retained");
}

async function typedReveals() {
  const owner = await learner();
  let typed = await open(owner, "boundary");
  let button = await startSession(owner, { restartOf: typed.id });
  const before = calls.tutor;
  typed = await act(owner, typed, "ask", {
    message: "Can you show me just one worked step?",
    draft: "lo = 0",
  });
  button = await act(owner, button, "step", { draft: "lo = 0" });
  // The first step of this plan carries half of the solution's code, so a request for a start gets
  // its description only; asking again shows the code. Typed and button requests behave the same.
  assert.deepEqual(last(typed).reply, last(button).reply);
  assert.match(last(typed).reply!.text, /described without its code/);
  assert.equal(last(typed).reply!.steps[0]!.code, null);
  assert.ok(last(typed).reply!.steps[0]!.action.length > 10);
  assert.equal(typed.steps.shown.length, 0);
  typed = await act(owner, typed, "ask", { message: "show me one step" });
  button = await act(owner, button, "step");
  assert.deepEqual(last(typed).reply, last(button).reply);
  assert.ok(last(typed).reply!.steps[0]!.code);
  assert.equal(typed.steps.shown.length, 1);
  assert.equal(typed.steps.full, false);

  typed = await act(owner, typed, "ask", {
    message: "show only one more step",
  });
  button = await act(owner, button, "step");
  assert.deepEqual(last(typed).reply, last(button).reply);
  assert.deepEqual(last(typed).reply?.steps.map((step) => step.index), [2]);
  assert.equal(typed.steps.full, false);

  handlers.tutor = () => ({
    ...scriptedTutor({ student: { request: "ask" }, plan: {} }),
    move: "answer",
    text: "I can't show the full solution, but I can give a hint.",
  });
  const fullRequest = {
    turnId: randomUUID(),
    message: "Please show me the full worked solution now, including code.",
  };
  try {
    typed = await act(owner, typed, "ask", fullRequest);
  } finally {
    handlers.tutor = undefined;
  }
  button = await act(owner, button, "all_steps");
  assert.deepEqual(last(typed).reply, last(button).reply);
  assert.equal(last(typed).action, "ask");
  assert.equal(last(typed).message, fullRequest.message);
  assert.deepEqual(last(typed).reply?.steps.map((step) => step.index), [3]);
  assert.deepEqual(typed.steps, button.steps);
  assert.equal(typed.draft, "lo = 0");
  assert.equal(typed.steps.full, true);
  assert.equal(calls.tutor, before, "explicit reveals need no tutor provider call");

  const replay = await act(owner, typed, "ask", fullRequest);
  assert.deepEqual(replay.turns, typed.turns);
  const { rows } = await pool.query(
    "SELECT state FROM tutor_sessions WHERE id=$1",
    [typed.id],
  );
  assert.deepEqual(rows[0].state.help.map((entry: { kind: string }) => entry.kind), [
    "step_outline", "step", "step", "full_solution",
  ]);

  let guarded = await startSession(owner, { restartOf: typed.id });
  for (const move of ["show_all_steps", "show_step"]) {
    handlers.tutor = () => ({
      ...scriptedTutor({ student: { request: "ask" }, plan: {} }),
      move,
    });
    try {
      for (const message of [
        "Don’t show me the solution, just a hint.",
        "Don't show one more step.",
        '"Show me the full solution" is what my friend wrote.',
        "Show me the full solution? Actually, just a hint.",
      ]) {
        guarded = await act(owner, guarded, "ask", { message });
        assert.equal(last(guarded).reply?.steps.length ?? 0, 0, message);
        assert.equal(guarded.steps.shown.length, 0, message);
      }
    } finally {
      handlers.tutor = undefined;
    }
  }

  const limitedOwner = await learner();
  const ex = exercise("boundary");
  handlers.plan = () => ({
    ...ex.plan,
    reference: "def first_last(values, target):\n    return (-999, -999)",
  });
  let limited: Session;
  try {
    limited = await open(limitedOwner, "boundary");
  } finally {
    handlers.plan = undefined;
  }
  assert.equal(limited.plan.status, "limited");
  assert.equal(limited.plan.stepsAvailable, false);
  const beforeUnavailable = calls.tutor;
  const unavailable = await act(limitedOwner, limited, "ask", fullRequest);
  const unavailableButton = await act(limitedOwner, unavailable, "all_steps");
  assert.deepEqual(last(unavailable).reply, last(unavailableButton).reply);
  assert.equal(last(unavailable).reply?.kind, "notice");
  assert.equal(unavailableButton.steps.full, false);
  assert.equal(calls.tutor, beforeUnavailable);
}

async function actions() {
  const a = await learner(),
    boundary = exercise("boundary");
  let s = await open(a, "boundary");
  // B03/B04: one deliberate click shows one step, nothing more; "why" explains it; the draft survives.
  s = await act(a, s, "step", { draft: "lo = 0" });
  assert.equal(last(s).reply?.steps[0]?.code, null, "a large first step is described before its code is shown");
  s = await act(a, s, "step");
  assert.equal(last(s).reply?.steps.length, 1);
  assert.equal(last(s).reply?.steps[0]?.why, null);
  assert.equal(s.steps.shown.length, 1);
  assert.equal(
    /lower\(target \+ 1\)/.test(wire(s)),
    false,
    "later steps are not shipped early",
  );
  const turnId = randomUUID();
  s = await act(a, s, "why", { stepIndex: 1, turnId });
  s = await act(a, s, "why", { stepIndex: 1, turnId });
  assert.match(last(s).reply!.steps[0]!.why!, /halves/);
  assert.equal(
    s.turns.length,
    3,
    "F03: a repeated click with the same id is one action",
  );
  assert.equal(s.draft, "lo = 0");
  // B06: a typed request and the button reach the same reveal.
  const typed = await act(a, s, "ask", {
    message: "can you show me the next step please",
  });
  assert.equal(last(typed).reply?.kind, "steps");
  assert.equal(last(typed).reply?.steps[0]?.index, 2);
  s = await act(a, typed, "all_steps");
  assert.equal(s.steps.full, true);
  assert.equal(s.steps.shown.length, 3);
  assert.equal(
    (await getSession(a, s.id)).steps.shown.length,
    3,
    "a refresh shows the same exposure",
  );
  // C06: "no code" persists, and a later reply that contains code is withheld.
  const b = await learner();
  let t = await open(b, "boundary");
  t = await act(b, t, "ask", {
    draft: boundary.drafts.midpoint!,
    message: "give me a hint but no cod please",
  });
  assert.equal(t.preferences.noCode, true);
  assert.equal(last(t).reply?.kind, "hint");
  handlers.tutor = () => ({
    ...scriptedTutor({ student: { request: "hint" }, plan: {} }),
    text: "Change it to:\n    hi = mid - 1",
  });
  t = await act(b, t, "hint");
  handlers.tutor = undefined;
  assert.notEqual(
    last(t).reply?.basis,
    "model",
    "a reply with code against the standing preference is not shown",
  );
  assert.equal(/hi = mid - 1\b/.test(last(t).reply?.text ?? ""), false);
  handlers.tutor = () => ({
    ...scriptedTutor({ student: { request: "ask" }, plan: {} }),
    move: "show_step",
  });
  t = await act(b, t, "hint", { message: "please don't show another step" });
  handlers.tutor = undefined;
  assert.equal(
    t.steps.shown.length,
    0,
    "a hint request never reveals a worked step",
  );

  // B05: a check uses the just-typed line; a late autosave cannot overwrite it.
  const c = await learner();
  let u = await open(c, "boundary");
  const stale = u.revision;
  u = await act(c, u, "check", { draft: boundary.drafts.twoSearches! });
  assert.equal(last(u).reply?.assessment?.verdict, "solved");
  await assert.rejects(saveDraft(c, u.id, "older text", stale), is409);
  assert.equal((await getSession(c, u.id)).draft, boundary.drafts.twoSearches);
  // B11: the draft a reply was about can be read back.
  assert.equal(
    (await turnDraft(c, u.id, last(u).id)).draft,
    boundary.drafts.twoSearches,
  );
}

async function conversations() {
  await storeSharedPlan(REVIEWED_PLANS[0]!.text, REVIEWED_PLANS[0]!.plan);
  const zero =
    "def greatest(nums):\n    largest = 0\n    for n in nums:\n        if n > largest:\n            largest = n\n    return largest\n";
  // Conversation A: the same code, two different requests.
  const a = await learner(),
    before = calls.plan;
  let s = await ready(
    a,
    (await startSession(a, { problemId: "greatest-in-list" })).id,
  );
  assert.equal(
    calls.plan,
    before,
    "a reviewed plan is used without a preparation call",
  );
  s = await act(a, s, "ask", {
    draft: zero,
    message:
      "Just tell me whether assigning zero is legal Python. Don't tell me if it solves it.",
    selection: { source: "draft", text: "largest = 0", line: 2 },
  });
  assert.equal(last(s).reply?.kind, "answer");
  assert.equal(last(s).reply?.cases.length, 0);
  assert.equal(last(s).reply?.assessment, null);
  assert.equal(
    /-8|-3|negative|first number/.test(last(s).reply!.text),
    false,
    "C01: the syntax-only answer carries no counterexample or strategy",
  );
  assert.equal(last(s).selection?.line, 2);
  s = await act(a, s, "ask", {
    message:
      "Okay, now I think it works on every list because bigger numbers replace it.",
  });
  assert.equal(last(s).reply?.kind, "predict");
  const shown = last(s).reply!.cases;
  assert.ok(
    shown.length >= 1 &&
      shown.every(
        (c) =>
          c.outcome === "hidden" && c.returned === null && c.expected === null,
      ),
    "a prediction shows inputs only",
  );
  const failingInput = shown[shown.length - 1]!.input;
  assert.match(failingInput, /-/);
  s = await act(a, s, "ask", {
    message: "Before I predict, is this line valid Python? Only check the syntax.",
    selection: { source: "draft", text: "largest = 0", line: 2 },
  });
  assert.equal(last(s).reply?.kind, "answer");
  assert.equal(last(s).reply?.cases.length, 0, "a side question must leave the prediction hidden");
  s = await act(a, s, "ask", { message: "it returns 0 for that one" });
  const revealed = last(s).reply!.cases.find((c) => c.input === failingInput)!;
  assert.equal(revealed.returned, "0");
  assert.equal(revealed.outcome, "mismatch");
  assert.equal(
    /nums\[0\]|first number|None/.test(last(s).reply!.text),
    false,
    "C08: the repair is left to the student",
  );
  // C07: "why did that happen" is grounded in the case just shown, also after a refresh.
  s = await getSession(a, s.id);
  s = await act(a, s, "ask", { message: "why did that happen?" });
  assert.ok(last(s).reply!.text.includes(failingInput));
  const payload = tutorPayloads[tutorPayloads.length - 1];
  assert.ok(
    payload.conversation.some((t: any) =>
      t.cases_shown.some(
        (c: any) => c.input === failingInput && c.returned === "0",
      ),
    ),
  );
  const repaired = zero.replace("largest = 0", "largest = nums[0]");
  s = await act(a, s, "check", { draft: repaired });
  assert.equal(last(s).reply?.assessment?.verdict, "solved");
  assert.equal(last(s).reply?.assessment?.basis, "executed");
  assert.equal(s.stage, "solved");
  assert.equal(
    tutorPayloads[tutorPayloads.length - 1].conversation.some(
      (t: any) => t.about_an_earlier_draft,
    ),
    false,
    "checking repaired code excludes the earlier draft's verdict",
  );
  // The other student, same code, asks what the variable is for.
  const b = await learner();
  let t = await ready(
    b,
    (await startSession(b, { problemId: "greatest-in-list" })).id,
  );
  t = await act(b, t, "explain", {
    draft: zero,
    selection: { source: "draft", text: "largest", line: 2 },
  });
  assert.equal(last(t).reply?.kind, "explain");
  assert.equal(last(t).reply?.cases.length, 0);

  // C03: "stuck" then "idk what you mean" gets a different, more concrete intervention.
  const c = await learner();
  let u = await open(c, "boundary");
  u = await act(c, u, "ask", { message: "stuck" });
  const firstHelp = last(u).reply!.text;
  u = await act(c, u, "ask", { message: "idk what you mean" });
  assert.notEqual(last(u).reply!.text, firstHelp);
  assert.match(last(u).reply!.text, /Compare the call first_last\(/);
  assert.match(last(u).reply!.text, /\[\]/, "the contrast includes a concrete empty-list case");
  // C05: a narrow question about the signature is answered from the draft itself.
  u = await act(c, u, "ask", {
    draft: "def first_last(values):\n    pass\n",
    message: "Just tell me whether my function accepts one argument, a list",
  });
  assert.match(last(u).reply!.text, /1 parameter/);
  assert.equal(last(u).reply?.kind, "answer");
  // C10: a language question is answered for the stated language; nothing is executed for C++.
  const d = await learner();
  let v = await open(d, "division");
  assert.equal(v.plan.language, "text");
  v = await act(d, v, "ask", {
    message: "what does integer division do here?",
  });
  assert.match(last(v).reply!.text, /C\+\+/);
  assert.equal(last(v).reply?.cases.length, 0);
  v = await act(d, v, "run", { draft: "int a = 7;", input: "" });
  assert.equal(
    last(v).reply?.run?.status,
    "syntax",
    "C++ text is never reported as an executed C++ result",
  );
}

async function evidence() {
  const a = await learner(),
    boundary = exercise("boundary");
  let s = await open(a, "boundary");
  // D03/B12: right outputs, wrong growth. Run and Check say different things.
  s = await act(a, s, "run", {
    draft: boundary.drafts.linear!,
    input: "first_last([1, 3, 3, 3, 9], 3)",
  });
  assert.equal(last(s).reply?.kind, "run");
  assert.equal(last(s).reply?.run?.returned, "(1, 3)");
  assert.equal(
    last(s).reply?.assessment,
    null,
    "a run reports behaviour, not a judgement",
  );
  s = await act(a, s, "check");
  const judged = last(s).reply!.assessment!;
  assert.deepEqual(
    [
      judged.output,
      judged.constraints,
      judged.constraintsBasis,
      judged.verdict,
    ],
    ["passed", "not_met", "measured", "not_yet"],
  );
  assert.equal(s.stage, "working");
  // C11/G05: a model that rejects a valid alternative, or accepts a wrong one, is overruled by the run.
  handlers.tutor = () => ({
    ...scriptedTutor({
      student: { request: "check" },
      plan: {},
      evidence: {
        code_was_run: true,
        cases_run: 1,
        cases_passed: 0,
        failing_cases: [{ id: "c1" }],
      },
    }),
    text: "This does not follow the expected solution.",
    show_cases: [],
  });
  s = await act(a, s, "check", { draft: boundary.drafts.bisect! });
  assert.equal(last(s).reply?.basis, "evidence");
  assert.equal(last(s).reply?.assessment?.output, "passed");
  assert.notEqual(
    last(s).reply?.assessment?.verdict,
    "not_yet",
    "a valid method is not rejected for differing from the reference",
  );
  assert.equal(s.stage, "solved", "every check and the measured limit passing accepts a valid method without the model's verdict");
  handlers.tutor = () => ({
    ...scriptedTutor({
      student: { request: "check" },
      plan: {},
      evidence: { code_was_run: true, cases_run: 3, cases_passed: 3 },
    }),
  });
  s = await act(a, s, "check", { draft: boundary.drafts.midpoint! });
  handlers.tutor = undefined;
  assert.notEqual(last(s).reply?.assessment?.verdict, "solved", "a wrong solution is never accepted");
  assert.equal(last(s).reply?.assessment?.output, "failed");
  assert.equal(last(s).reply?.cases[0]?.outcome, "mismatch");
  s = await act(a, s, "check", { draft: boundary.drafts.syntaxError! });
  assert.match(last(s).reply!.text, /does not parse/);
  s = await act(a, s, "check", { draft: boundary.drafts.twoSearches! });
  assert.equal(s.stage, "solved");

  // D09/D10: print versus return, a runaway loop, an exception, and recovery of the runner.
  const b = await learner();
  let t = await open(b, "debug");
  t = await act(b, t, "run", {
    draft: "def last_negative(values):\n    print(3)\n",
    input: "last_negative([3, -1, 4, -2])",
  });
  assert.deepEqual(
    [last(t).reply!.run!.returned, last(t).reply!.run!.printed],
    ["None", "3\n"],
  );
  t = await act(b, t, "run", {
    draft: "def last_negative(values):\n    while True:\n        pass\n",
    input: "last_negative([1])",
  });
  assert.equal(last(t).reply?.run?.status, "stopped");
  t = await act(b, t, "run", {
    draft: "def last_negative(values):\n    return values[10]\n",
    input: "last_negative([1])",
  });
  assert.equal(last(t).reply?.run?.status, "error");
  assert.equal(last(t).reply?.run?.line, 2);
  t = await act(b, t, "run", {
    draft: exercise("debug").drafts.fixed!,
    input: "last_negative([3, -1, 4, -2])",
  });
  assert.equal(last(t).reply?.run?.returned, "3");
  assert.ok(
    last(t).reply!.run!.trace.length > 0,
    "a trace of the student's own run is available",
  );
  t = await act(b, t, "check", { draft: exercise("debug").drafts.fragment! });
  assert.equal(last(t).reply?.assessment?.verdict, "none");
  assert.equal(last(t).reply?.assessment?.output, "not_run");
  assert.match(last(t).reply?.text ?? "", /before any test could run\. NameError:/);
}

async function followUps() {
  const a = await learner(),
    boundary = exercise("boundary");
  let s = await open(a, "boundary");
  await assert.rejects(startFollowUp(a, s.id), is409);
  s = await act(a, s, "check", { draft: boundary.drafts.midpoint! });
  s = await act(a, s, "check", { draft: boundary.drafts.twoSearches! });
  assert.equal(s.followUp.status, "available");
  // E02: a defective proposal is repaired once; only a validated prompt reaches the student.
  let proposals = 0;
  handlers.follow = () =>
    ++proposals === 1 ? FOLLOW_UPS.giveaway : FOLLOW_UPS.good;
  await freeBudget(a);
  let f = await startFollowUp(a, s.id);
  handlers.follow = undefined;
  assert.equal(proposals, 2);
  assert.equal(f.kind, "followup");
  assert.equal(f.problem.title, "Smallest machine setting that passes");
  assert.equal(f.plan.status, "ready");
  // E03: nothing names the connection, the skill or the earlier mistake.
  for (const re of [
    /boundary/i,
    /continuing past/i,
    /candidate/,
    /(earlier|previous|last) (problem|task|mistake)/i,
    /shortcut/i,
    /hi = mid/,
  ])
    assert.equal(
      re.test(wire(f)),
      false,
      `the new problem's payload does not contain ${re}`,
    );
  assert.equal(
    (await startFollowUp(a, s.id)).id,
    f.id,
    "an unattempted new problem is resumed, not replaced",
  );
  let record = GetLearningRecordResponse.parse(await learningRecord(a));
  assert.equal(
    JSON.stringify(record).includes("continuing past a match"),
    false,
    "the record holds back what the new problem is for until its first attempt",
  );
  // E06: a failed factual question has no prepared fallback and leaves the first attempt unaided.
  handlers.tutor = () =>
    Response.json({ error: { message: "Upstream error" } }, { status: 502 });
  const questionId = randomUUID();
  const factualQuestion = "Is x = 0 valid Python? Only answer that.";
  f = await act(a, f, "ask", {
    message: factualQuestion,
    turnId: questionId,
  });
  assert.equal(last(f).status, "retryable");
  handlers.tutor = undefined;
  // E04: the first answer is on record before it is evaluated, as unaided.
  const firstDraft = FOLLOW_UPS.good.variant.shortcut_code;
  let seenBeforeReply: any = null;
  handlers.tutor = async (data) => {
    seenBeforeReply = (
      await pool.query("SELECT state FROM tutor_sessions WHERE id=$1", [f.id])
    ).rows[0].state.attempts;
    return scriptedTutor(data);
  };
  f = await act(a, f, "check", { draft: firstDraft });
  handlers.tutor = undefined;
  assert.equal(
    seenBeforeReply.length,
    1,
    "the attempt was saved before the tutor evaluated it",
  );
  assert.deepEqual(seenBeforeReply[0].helpBefore, []);
  assert.equal(last(f).reply?.assessment?.output, "failed");
  f = await act(a, f, "ask", {
    message: factualQuestion,
    turnId: questionId,
  });
  assert.equal(
    f.turns.filter((t) => t.id === questionId).length,
    1,
    "the retry is the same turn",
  );
  assert.equal(f.turns.find((t) => t.id === questionId)!.status, "delivered");
  f = await act(a, f, "ask", {
    message: "can I have a hint about where to start? (in words)",
  });
  assert.equal(last(f).reply?.kind, "predict");
  f = await act(a, f, "check", { draft: FOLLOW_UPS.good.plan.reference });
  assert.equal(f.stage, "solved");
  record = GetLearningRecordResponse.parse(await learningRecord(a));
  const entry = record.entries.find((e) => e.sessionId === f.id)!;
  assert.equal(entry.firstAttempt?.unaided, true);
  assert.match(
    entry.observation ?? "",
    /before any help from this app: it matched \d of 6 checked inputs/,
  );
  assert.ok(
    entry.notes.some((n) =>
      /Help shown after the first attempt:.*a test input chosen by the tutor/.test(n),
    ),
    "later help is recorded separately from the first attempt",
  );
  assert.ok(
    entry.notes.some((n) => /Reached an accepted solution later/.test(n)),
  );
  // E08: after a failed first attempt and help, another fresh item starts with its own first attempt.
  await freeBudget(a);
  handlers.follow = () => ({
    variant: {
      ...FOLLOW_UPS.good.variant,
      title: "Lowest dial position",
      prompt: FOLLOW_UPS.good.variant.prompt
        .replace(/machine/g, "radio")
        .replace(/setting/g, "dial position"),
    },
    plan: { ...FOLLOW_UPS.good.plan, title: "Lowest dial position" },
  });
  const again = await startFollowUp(a, f.id);
  handlers.follow = undefined;
  assert.notEqual(again.id, f.id);
  assert.equal(again.firstAttemptRecorded, false);
  assert.equal((await getSession(a, f.id)).firstAttemptRecorded, true);
  // E05: correct by a route that avoids the target idea is recorded as correct, with nothing concluded about the idea.
  handlers.tutor = (data) => ({ ...scriptedTutor(data), idea: "bypassed" });
  const bypass = await act(a, again, "check", {
    draft: FOLLOW_UPS.good.plan.oracle,
  });
  handlers.tutor = undefined;
  const bypassEntry = (await learningRecord(a)).entries.find(
    (e) => e.sessionId === again.id,
  )!;
  assert.equal(last(bypass).reply?.assessment?.output, "passed");
  assert.match(bypassEntry.observation ?? "", /does not call for/);
  // Both proposals defective: nothing is shown and the reason is given.
  const b = await learner();
  let t = await open(b, "boundary");
  t = await act(b, t, "check", { draft: boundary.drafts.twoSearches! });
  handlers.follow = () => FOLLOW_UPS.contradictory;
  await freeBudget(b);
  t = await startFollowUp(b, t.id);
  handlers.follow = undefined;
  assert.equal(t.kind, "original");
  assert.equal(t.followUp.status, "unavailable");
  assert.match(t.followUp.note, /did not pass its checks/);
  // E07: a disputed record is rechecked by running the saved work, and one encounter makes no pattern.
  const disputed = await disputeRecord(
    b,
    t.id,
    "I think my first answer was right.",
  );
  assert.ok(
    disputed.entries
      .find((e) => e.sessionId === t.id)!
      .notes.some((n) => /Rechecked on .*matched 10 of 10/.test(n)),
  );
  assert.equal(disputed.patterns.length, 0);
}

async function skillTimeline() {
  const a = await learner();
  const boundary = exercise("boundary");
  let s = await open(a, "boundary");
  s = await act(a, s, "check", { draft: boundary.drafts.midpoint! });
  s = await act(a, s, "check", { draft: boundary.drafts.twoSearches! });
  await freeBudget(a);
  let child = await startFollowUp(a, s.id);
  const linked = (record: Awaited<ReturnType<typeof learningRecord>>) =>
    record.patterns.some((p) => p.sessionIds.includes(s.id) && p.sessionIds.includes(child.id));
  assert.equal(linked(await learningRecord(a)), false);
  child = await act(a, child, "check", { draft: FOLLOW_UPS.good.plan.reference });
  assert.equal(child.stage, "solved");
  assert.equal(linked(await learningRecord(a)), true);
  assert.equal(linked(await disputeRecord(a, s.id, "Please recheck the observation.")), false);
}

async function protectedHints() {
  const owner = await learner();
  let s = await open(owner, "boundary");
  const leak = "Once you find a match, keep looking toward the lower end so you can locate the earliest one.";
  const proposal = (move: string, text: string) => (data: any) =>
    ({ ...scriptedTutor(data), move, text, verdict: "none", show_cases: [] });
  try {
    // Even an answer-shaped paraphrase of the private decision needs review on a hint request.
    handlers.tutor = proposal("answer", leak);
    let reviewed = false;
    handlers.hintReview = data => {
      reviewed = true;
      assert.equal(data.candidate, leak);
      assert.ok(data.decisions.length);
      return { verdict: "reveals_decision", tactic: "subgoal", learner_still_decides: "" };
    };
    s = await act(owner, s, "ask", { message: "One hint; leave the search rule to me." });
    assert.ok(reviewed);
    const first = last(s).reply!;
    assert.equal(first.kind, "hint");
    assert.equal(first.basis, "prepared");
    assert.doesNotMatch(JSON.stringify(first), /lower end|earliest one/);
    const before = calls.hintReview;
    handlers.tutor = proposal("hint", first.text);
    s = await act(owner, s, "hint");
    assert.equal(calls.hintReview, before, "a word-for-word repeat requires no extra inference");
    assert.match(last(s).reply!.text, /Compare the call first_last\(/);
    assert.notEqual(last(s).reply!.text, first.text);
    // A useful customized hint can pass, then a paraphrase using the same tactic cannot.
    const custom = "Picture a row of lockers with identical labels. What would count as finding both ends of one group?";
    handlers.tutor = proposal("hint", custom);
    handlers.hintReview = () => ({ verdict: "useful", tactic: "analogy", learner_still_decides: "how to search after a match" });
    s = await act(owner, s, "hint");
    assert.equal(last(s).reply!.text, custom);
    handlers.tutor = proposal("hint", "Imagine labeled lockers in a row. Which ones mark both ends of the group?");
    s = await act(owner, s, "ask", { message: "I'm still stuck" });
    assert.doesNotMatch(last(s).reply!.text, /lockers/i);
    handlers.tutor = proposal("hint", "use: self_explanation");
    s = await act(owner, s, "hint", { draft: "lo = 0" });
    assert.match(last(s).reply!.text, /lo = 0/);
    // Existing generated footholds may contain a solution. Even an outage cannot surface them.
    const fresh = await startSession(owner, { restartOf: s.id });
    handlers.tutor = () => Response.json({ error: { message: "temporarily unavailable" } }, { status: 503 });
    const offline = await act(owner, fresh, "hint");
    assert.equal(last(offline).reply!.text, first.text);
    const again = await act(owner, offline, "hint");
    assert.match(last(again).reply!.text, /Compare the call first_last\(/);
    const partial = await act(owner, again, "ask", {
      draft: "lo = 0", message: "One small hint without naming the method.",
    });
    assert.equal(last(partial).reply!.basis, "prepared");
    assert.match(last(partial).reply!.text, /lo = 0/);
    handlers.tutor = proposal("hint", leak);
    handlers.hintReview = () => ({ malformed: true });
    const unchecked = await act(owner, partial, "hint");
    assert.equal(last(unchecked).reply!.basis, "prepared");
    assert.doesNotMatch(last(unchecked).reply!.text, /lower end/);
    const narrow = await act(owner, unchecked, "ask", {
      message: "Don't give me a hint. Is this assignment valid Python? Only answer that.",
    });
    assert.equal(last(narrow).status, "retryable", "a wrongly labelled hint is withheld on a factual-only request");
  } finally {
    handlers.tutor = undefined;
    handlers.hintReview = undefined;
  }
}

async function hintRevision() {
  const owner = await learner();
  const session = await open(owner, "boundary");
  const priorEnv = { NODE_ENV: process.env.NODE_ENV, HARNESS_HOST: process.env.HARNESS_HOST,
    EXPLAINIT_LOCAL_UNCAPPED_INFERENCE: process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE };
  Object.assign(process.env, { NODE_ENV: "development", HARNESS_HOST: "127.0.0.1", EXPLAINIT_LOCAL_UNCAPPED_INFERENCE: "1" });
  const concrete = "Imagine three items, all marked with the target. Which positions would you expect someone to report?";
  const ask = "Give me one concrete next thing to try. Don't tell me which change to make. Hold off on code.";
  try {
    const initialCalls = calls.hintRevision;
    handlers.tutor = data => ({ ...scriptedTutor(data), move: "predict", text: "Predict the result on this input.", verdict: "none", show_cases: ["c99"] });
    handlers.hintRevision = data => {
      assert.equal(data.reason, "no_verified_case");
      assert.match(data.guidance, /hypothetical/);
      return { hint: concrete };
    };
    handlers.hintReview = () => ({ verdict: "useful", tactic: "prediction", learner_still_decides: "what positions count" });
    const repaired = await act(owner, session, "ask", { message: ask });
    assert.equal(calls.hintRevision - initialCalls, 1);
    assert.equal(last(repaired).reply?.text, concrete);
    assert.equal(last(repaired).reply?.basis, "model");
    assert.deepEqual(last(repaired).reply?.cases, []);

    const fresh = await startSession(owner, { restartOf: session.id });
    handlers.tutor = data => ({ ...scriptedTutor(data), move: "hint", text: "What do you think?", verdict: "none", show_cases: [] });
    handlers.hintReview = () => ({ verdict: "too_vague", tactic: "subgoal", learner_still_decides: "" });
    handlers.hintRevision = data => {
      assert.equal(data.reason, "too_vague");
      assert.match(data.guidance, /specific action/);
      return { hint: "Think about the problem again." };
    };
    const fallback = await act(owner, fresh, "ask", { message: ask });
    assert.equal(calls.hintRevision - initialCalls, 2, "the second rejection cannot start another revision");
    assert.equal(last(fallback).reply?.basis, "prepared");
    assert.doesNotMatch(last(fallback).reply?.text ?? "", /Think about the problem again/);

    const another = await startSession(owner, { restartOf: session.id });
    handlers.tutor = data => {
      assert.equal(data.specific_next_action_requested, true);
      assert.ok(data.hint_options.every((hint: { tactic: string }) => ["prediction", "contrast"].includes(hint.tactic)));
      return { ...scriptedTutor(data), move: "hint", text: "use: subgoal", verdict: "none", show_cases: [] };
    };
    handlers.hintRevision = data => {
      assert.equal(data.reason, "too_vague");
      return { hint: concrete };
    };
    handlers.hintReview = () => ({ verdict: "useful", tactic: "prediction", learner_still_decides: "which positions count" });
    const tailored = await act(owner, another, "ask", { message: "Point me to one doable step without solving it." });
    assert.equal(calls.hintRevision - initialCalls, 3);
    assert.equal(last(tailored).reply?.text, concrete, "a general prepared prompt cannot skip the requested tailored action");
  } finally {
    delete handlers.tutor;
    delete handlers.hintRevision;
    delete handlers.hintReview;
    for (const [key, value] of Object.entries(priorEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function hintRevisionAtLimit() {
  const owner = await learner();
  const session = await open(owner, "boundary");
  const previous = process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE;
  process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE = "0";
  try {
    const before = { ...calls };
    const rejected = "Think about it some more.";
    handlers.tutor = data => ({ ...scriptedTutor(data), move: "hint", text: rejected, verdict: "none", show_cases: [] });
    handlers.hintReview = () => ({ verdict: "too_vague", tactic: "subgoal", learner_still_decides: "" });
    const result = await act(owner, session, "ask", { message: "Point me to one doable step without solving it." });
    assert.equal(calls.tutor - before.tutor, 1);
    assert.equal(calls.hintReview - before.hintReview, 1);
    assert.equal(calls.hintRevision - before.hintRevision, 0, "the two-request limit blocks another call");
    assert.equal(last(result).status, "delivered");
    assert.equal(last(result).reply?.basis, "prepared");
    assert.notEqual(last(result).reply?.text, rejected);
  } finally {
    delete handlers.tutor;
    delete handlers.hintReview;
    if (previous === undefined) delete process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE;
    else process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE = previous;
  }
}

async function openText(owner: string, text: string) {
  const submission = await confirmSubmission(owner, text);
  await freeBudget(owner);
  return ready(owner, (await startSession(owner, { submissionId: submission.id })).id);
}

// Shipping audit: a plan that fails validation or its own checks is corrected with the exact
// failure as feedback, and a failure that persists leaves an honest state with the draft kept.
async function preparationRecovery() {
  const before = { ...calls };
  const plans: any[] = [], repairs: any[] = [];
  try {
    // One schema failure: the next attempt is told which fields failed.
    const a = await learner();
    handlers.plan = (data) => {
      plans.push(data);
      return plans.length === 1 ? { ...WARM_SPELL.plan, compare: "loosely", steps: [] } : WARM_SPELL.plan;
    };
    let s = await openText(a, WARM_SPELL.text);
    assert.equal(calls.plan - before.plan, 2, "a schema failure is retried once without a click");
    assert.equal(plans[0].previous_attempt_rejected, undefined);
    assert.ok(plans[1].previous_attempt_rejected.failed_fields.some((f: string) => f.startsWith("compare")));
    assert.ok(plans[1].previous_attempt_rejected.failed_fields.some((f: string) => f.startsWith("steps")));
    assert.equal(s.plan.status, "ready");
    assert.equal(s.plan.canCheck, true);

    // One wrong reference: the repair is told what the reference returned on a named case.
    const b = await learner();
    handlers.plan = () => ({ ...WARM_SPELL.plan, reference: "def longest_warm_spell(readings, threshold):\n    return readings\n" });
    handlers.repair = (data) => {
      repairs.push(data);
      return { reference: WARM_SPELL.plan.reference, cases: [] };
    };
    s = await openText(b, `${WARM_SPELL.text} `);
    assert.equal(repairs.length, 1);
    assert.match(repairs[0].cases[0].note, /The reference returned \[.*\] where 3 was expected/);
    assert.equal(repairs[0].cases[0].status, "conflict");
    assert.equal(s.plan.status, "ready");
    assert.equal(s.plan.checkedCases, WARM_SPELL.plan.cases.length, "cases the first reference failed are verified against the corrected one");
    assert.equal(s.plan.stepsAvailable, true);
    s = await act(b, s, "check", { draft: WARM_SPELL.drafts.countsAll });
    assert.equal(last(s).reply?.assessment?.output, "failed");
    assert.equal(s.stage, "working");
    s = await act(b, s, "step");
    assert.match(JSON.stringify(last(s).reply?.steps), /run = 0/, "the worked solution shown is the one that passed the checks");
    s = await act(b, s, "check", { draft: WARM_SPELL.drafts.correct });
    assert.equal(last(s).reply?.assessment?.output, "passed");
    assert.equal(s.stage, "solved");

    // One sparse class plan: the repair is told which operations have no check.
    const c = await learner();
    repairs.length = 0;
    handlers.plan = () => ({ ...STAMP_CARD.plan, cases: STAMP_CARD.plan.cases.slice(0, 1) });
    handlers.repair = (data) => {
      repairs.push(data);
      return { cases: STAMP_CARD.plan.cases, required_operations: STAMP_CARD.plan.required_operations };
    };
    s = await openText(c, STAMP_CARD.text);
    assert.equal(repairs.length, 1);
    assert.deepEqual(repairs[0].missing_operations, ["redeem"]);
    assert.equal(s.plan.status, "ready");
    s = await act(c, s, "check", { draft: STAMP_CARD.drafts.noReset });
    assert.equal(last(s).reply?.assessment?.output, "failed");
    assert.match(last(s).reply?.cases[0]?.input ?? "", /redeem\(\)/, "the failing check observes state after a redemption");
    s = await act(c, s, "check", { draft: STAMP_CARD.drafts.correct });
    assert.equal(last(s).reply?.assessment?.output, "passed");
    assert.equal(s.stage, "solved");

    // Two slips in how cases are written are read as intended without another request: a single
    // argument given without its outer tuple, and an expected exception written as a constructor.
    const f = await learner();
    const repairsSoFar = calls.repair;
    handlers.plan = () => ({ ...WARM_SPELL.plan, title: "Total of some values",
      entry: { name: "total", params: ["values"] },
      reference: "def total(values):\n    if not values:\n        raise ValueError('no values')\n    return sum(values)\n",
      oracle: "def total(values):\n    if len(values) == 0:\n        raise ValueError('no values')\n    result = 0\n    for value in values:\n        result += value\n    return result\n",
      cases: [
        { args: "(1, 2, 3)", expected: "6", source: "derived", purpose: "three values" },
        { args: "(4, 5)", expected: "9", source: "derived", purpose: "two values" },
        { args: "(7, 8, 9, 10)", expected: "34", source: "derived", purpose: "four values" },
        { args: "((),)", expected: "ValueError('no values')", source: "derived", purpose: "nothing to add" },
        { args: "((0,),)", expected: "0", source: "derived", purpose: "a single zero" },
        { args: "((-2, 2),)", expected: "0", source: "derived", purpose: "values that cancel" },
      ] });
    s = await openText(f, "Write total(values) that returns the sum of a tuple of numbers and raises a ValueError for an empty tuple.");
    assert.equal(calls.repair - repairsSoFar, 0);
    assert.equal(s.plan.status, "ready");
    assert.equal(s.plan.checkedCases, 6);
    // The assignment quotes no message, so a student's own wording of the error is not held against them.
    s = await act(f, s, "check", { draft: "def total(values):\n    if not values:\n        raise ValueError('nothing to add')\n    return sum(values)\n" });
    assert.equal(last(s).reply?.assessment?.output, "passed");
    s = await act(f, s, "check", { draft: "def total(values):\n    if not values:\n        raise KeyError('nothing to add')\n    return sum(values)\n" });
    assert.equal(last(s).reply?.assessment?.output, "failed");

    // A repair that cannot help ends in a limited state that says what still works.
    const d = await learner();
    handlers.plan = () => ({ ...WARM_SPELL.plan, oracle: "def longest_warm_spell(readings, threshold):\n    raise ValueError('unfinished')\n" });
    handlers.repair = () => ({ cases: [] });
    const repairsBefore = calls.repair;
    s = await openText(d, `${WARM_SPELL.text}  `);
    assert.equal(calls.repair - repairsBefore, 1, "a repair that changes nothing is not repeated");
    assert.equal(s.plan.status, "limited");
    assert.equal(s.plan.canCheck, false);
    assert.match(s.plan.note, /ask questions|Run/);

    // A persistent provider error: one automatic retry, then a retryable failure with the draft kept.
    const e = await learner();
    const plansBefore = calls.plan;
    handlers.plan = () => Response.json({ error: { message: "Upstream error" } }, { status: 502 });
    s = await openText(e, `${WARM_SPELL.text}   `);
    assert.equal(calls.plan - plansBefore, 2);
    assert.equal(s.plan.status, "failed");
    assert.equal(s.plan.retryable, true);
    s = await saveDraft(e, s.id, WARM_SPELL.drafts.countsAll, s.revision);
    handlers.plan = () => WARM_SPELL.plan;
    await freeBudget(e);
    s = await ready(e, (await retryPlan(e, s.id)).id);
    assert.equal(s.plan.status, "ready");
    assert.equal(s.draft, WARM_SPELL.drafts.countsAll);
  } finally {
    delete handlers.plan;
    delete handlers.repair;
  }
}

async function warmSpell() {
  const owner = await learner();
  handlers.plan = () => WARM_SPELL.plan;
  try {
    let s = await openText(owner, `${WARM_SPELL.text}\n`);
    // A blank start gets an explanation, not a diagnosis.
    s = await act(owner, s, "explain");
    assert.equal(last(s).status, "delivered");
    assert.equal(last(s).reply?.kind, "explain");

    // An ordinary typed request for something to trace is a hint request. When the model's reply
    // and its one revision are both unusable, the prepared hint names a real input of this problem
    // and leaves the reset decision open.
    const before = { ...calls };
    handlers.tutor = (data) => ({ ...scriptedTutor(data), move: "predict", text: "What does your code give here?", show_cases: [] });
    handlers.hintRevision = () => ({});
    s = await act(owner, s, "ask", { draft: WARM_SPELL.drafts.countsAll, message: "Can you give me a small input to trace?" });
    assert.equal(calls.tutor - before.tutor, 1);
    assert.equal(calls.hintRevision - before.hintRevision, 1, "the exact rejection reaches one revision request");
    let reply = last(s).reply!;
    assert.equal(reply.kind, "hint");
    assert.equal(reply.basis, "prepared");
    assert.match(reply.text, /longest_warm_spell\(\[/, "the hint names a real call for this problem");
    assert.equal(reply.notice, undefined, "a grounded hint carries no failure notice");
    assert.equal(/run = 0|reset|start over/i.test(reply.text), false, "the reset decision is left to the student");
    // A second hint on the same draft changes the teaching action.
    s = await act(owner, s, "hint");
    assert.notEqual(last(s).reply?.text, reply.text);
    delete handlers.tutor;
    delete handlers.hintRevision;

    // A wrong draft with unusable model prose still shows what ran and unlocks nothing.
    handlers.tutor = () => "this is not JSON";
    const tutorBefore = calls.tutor;
    s = await act(owner, s, "check");
    assert.equal(calls.tutor - tutorBefore, 2, "an unusable assessment is asked for once more");
    reply = last(s).reply!;
    assert.equal(reply.basis, "evidence");
    assert.equal(reply.assessment?.output, "failed");
    assert.equal(s.followUp.status, "none");
    await assert.rejects(startFollowUp(owner, s.id), is409);

    // A check that the model answers with a hint still reports what the run showed.
    handlers.tutor = (data) => ({ ...scriptedTutor(data), move: "hint", text: "Try another input.", verdict: "none", show_cases: [] });
    s = await act(owner, s, "check");
    assert.equal(last(s).reply?.kind, "assess");
    assert.equal(last(s).reply?.assessment?.output, "failed");
    // A failed check never tells the student the repair, even when the model's reply does.
    handlers.tutor = (data) => ({ ...scriptedTutor(data), move: "assess", verdict: "not_yet",
      text: "Your count never starts over. Try setting it back to zero when a reading is too low." });
    const assessBefore = calls.tutor;
    s = await act(owner, s, "check");
    assert.equal(calls.tutor - assessBefore, 2);
    assert.equal(last(s).reply?.basis, "evidence");
    assert.equal(/setting it back|zero when/.test(last(s).reply?.text ?? ""), false);
    assert.equal(last(s).reply?.cases[0]?.outcome, "mismatch");
    handlers.tutor = () => "this is not JSON";

    // Every verified check passing is enough, whatever the model's prose did.
    s = await act(owner, s, "check", { draft: WARM_SPELL.drafts.correct });
    reply = last(s).reply!;
    assert.equal(reply.basis, "evidence");
    assert.equal(reply.assessment?.output, "passed");
    assert.equal(reply.assessment?.passed, WARM_SPELL.plan.cases.length);
    assert.equal(reply.assessment?.verdict, "solved");
    assert.equal(s.stage, "solved");
    assert.equal(s.followUp.status, "available");

    // A stated requirement that running code cannot show keeps acceptance separate from practice.
    const ruled = await learner();
    handlers.plan = () => ({ ...WARM_SPELL.plan, constraints: [
      { text: "Do not use slicing.", kind: "rule", source: "stated", bound: "none" },
    ] });
    let r = await openText(ruled, `${WARM_SPELL.text} Do not use slicing.`);
    r = await act(ruled, r, "check", { draft: WARM_SPELL.drafts.correct });
    assert.equal(last(r).reply?.assessment?.verdict, "none");
    assert.match(last(r).reply?.text ?? "", /Do not use slicing/);
    assert.equal(r.stage, "working");
    assert.equal(r.followUp.status, "available", "passing every check opens a new problem");
    // A later failing draft does not take back what the passing run opened, and is not accepted.
    r = await act(ruled, r, "check", { draft: WARM_SPELL.drafts.countsAll });
    assert.equal(last(r).reply?.assessment?.output, "failed");
    assert.equal(r.stage, "working");
    assert.equal(r.followUp.status, "available");
  } finally {
    delete handlers.plan;
    delete handlers.tutor;
    delete handlers.hintRevision;
  }
}

async function stampCard() {
  const owner = await learner();
  handlers.plan = () => STAMP_CARD.plan;
  try {
    let s = await openText(owner, `${STAMP_CARD.text}\n`);
    assert.equal(s.plan.status, "ready");
    // The audit's wording, with a no-code boundary: a sequence of calls, described in words.
    handlers.tutor = (data) => ({ ...scriptedTutor(data), move: "hint", text: "Think about what redeem should do.", show_cases: [] });
    handlers.hintReview = () => ({ verdict: "too_vague", tactic: "subgoal", learner_still_decides: "" });
    handlers.hintRevision = () => ({});
    s = await act(owner, s, "ask", {
      draft: STAMP_CARD.drafts.noReset,
      message: "Can you give me a short sequence of calls to trace? No code please, just words.",
    });
    let reply = last(s).reply!;
    assert.equal(last(s).status, "delivered");
    assert.equal(reply.kind, "hint");
    assert.match(reply.text, /start with StampCard\(2\)/);
    assert.match(reply.text, /stamp\(\)/);
    assert.equal(/\w+ = /.test(reply.text), false, "the sequence is given in words");
    assert.equal(reply.notice, undefined);
    assert.equal(/count = 0|reset/i.test(reply.text), false);
    delete handlers.tutor;
    delete handlers.hintReview;
    delete handlers.hintRevision;

    s = await act(owner, s, "check");
    assert.equal(last(s).reply?.assessment?.output, "failed");
    s = await act(owner, s, "check", { draft: STAMP_CARD.drafts.correct });
    assert.equal(s.stage, "solved");

    // A shortcut that crashes is repaired in place: the repair receives the exact call and error.
    const repairs: any[] = [];
    const before = { ...calls };
    handlers.follow = () => ({
      ...TANK_FOLLOW_UP,
      variant: { ...TANK_FOLLOW_UP.variant, shortcut_code: "def WaterTank(capacity):\n    return capacity\n" },
    });
    handlers.followRepair = (data) => {
      repairs.push(data);
      return { cases: [], shortcut_code: TANK_FOLLOW_UP.variant.shortcut_code };
    };
    await freeBudget(owner);
    let f = await startFollowUp(owner, s.id);
    assert.equal(calls.follow - before.follow, 1);
    assert.equal(calls.followRepair - before.followRepair, 1);
    assert.match(repairs[0].shortcut_results[0].error, /AttributeError|TypeError/);
    assert.match(repairs[0].shortcut_results[0].input, /WaterTank\(/);
    assert.ok(repairs[0].defects.length);
    assert.equal(f.kind, "followup");
    assert.equal(f.plan.status, "ready");
    assert.equal(f.problem.title, TANK_FOLLOW_UP.variant.title);
    assert.equal(/StampCard|redeem|shortcut/i.test(wire(f)), false);
    // The first attempt on the new problem is recorded before any help, and later help stays separate.
    f = await act(owner, f, "check", { draft: TANK_FOLLOW_UP.variant.shortcut_code });
    assert.equal(last(f).reply?.assessment?.output, "failed");
    f = await act(owner, f, "hint");
    const record = GetLearningRecordResponse.parse(await learningRecord(owner));
    const entry = record.entries.find((x) => x.sessionId === f.id)!;
    assert.equal(entry.firstAttempt?.unaided, true);
    assert.match(entry.observation ?? "", /before any help from this app/);
    assert.ok(entry.notes.some((n) => /Help shown after the first attempt/.test(n)));
  } finally {
    delete handlers.plan;
    delete handlers.tutor;
    delete handlers.hintReview;
    delete handlers.hintRevision;
    delete handlers.follow;
    delete handlers.followRepair;
  }
}

async function recurringHint() {
  const owner = await learner();
  const boundary = exercise("boundary");
  const wrong = boundary.drafts.midpoint!;
  let original = await open(owner, "boundary");
  original = await act(owner, original, "check", { draft: wrong });
  const next = await confirmSubmission(owner, boundary.text + " Use the function for a sorted list of sensor readings.");
  await freeBudget(owner);
  handlers.plan = () => boundary.plan;
  let current: Session;
  try {
    current = await ready(owner, (await startSession(owner, { submissionId: next.id })).id);
  } finally { handlers.plan = undefined; }
  current = await act(owner, current, "check", { draft: wrong });
  // This draft returns inside its loop, so the first hint is the library's contrast; the next one
  // reaches the model and may use the earlier observation.
  current = await act(owner, current, "hint");
  assert.equal(last(current).reply!.kind, "predict");
  current = await act(owner, current, "hint");
  assert.equal(tutorPayloads.at(-1).previously_observed_decision, boundary.plan.decisions[0]!.name);
  await disputeRecord(owner, original.id, "This observation did not fit my approach.");
  await act(owner, current, "hint");
  assert.equal(tutorPayloads.at(-1).previously_observed_decision, undefined);
}

// The diagnosis library: a failed run plus a code pattern only opens a question; the learner's own
// prediction, compared with the real run, decides which explanation is supported.
async function library() {
  const owner = await learner();
  const zero = exercise("coldest").drafts.zero!,
    early = exercise("coldest").drafts.early!;
  const record = async (id: string) =>
    (await learningRecord(owner)).entries.find((e) => e.sessionId === id)!;

  // A factual request on a matching draft stays factual: no probe, no library data sent to the model.
  let s = await open(owner, "coldest");
  s = await act(owner, s, "ask", { draft: zero, message: "Is lowest = 0 valid Python? Only answer that." });
  assert.equal(last(s).reply!.kind, "answer");
  assert.equal(last(s).reply!.cases.length, 0);
  assert.ok(!JSON.stringify(tutorPayloads.at(-1)).includes("Choose an initial value"));

  // A failed check opens an unconfirmed question and nothing more.
  s = await act(owner, s, "check");
  assert.equal(last(s).reply!.assessment!.output, "failed");
  let entry = await record(s.id);
  assert.deepEqual(entry.observations.map((o) => o.kind), ["unconfirmed"]);
  assert.match(entry.observations[0]!.text, /open question, not a finding/);

  // A hint request gets the entry's contrast: a passing and a failing input, results held back, no model call.
  const before = calls.tutor;
  s = await act(owner, s, "hint");
  let probe = last(s);
  assert.equal(calls.tutor, before, "the probe is prepared from evidence without a model call");
  assert.equal(probe.reply!.kind, "predict");
  assert.equal(probe.reply!.basis, "prepared");
  assert.equal(probe.reply!.cases.length, 2);
  assert.ok(probe.reply!.cases.every((c) => c.outcome === "hidden" && c.expected === null && c.returned === null));
  assert.equal(probe.reply!.cases[1]!.input, "coldest([5, 9, 6])");
  assert.doesNotMatch(probe.reply!.text, /initial|start|zero|negative/i);

  // The learner mispredicts what the code does: the mechanism reading is supported and the help is a trace.
  s = await act(owner, s, "ask", { message: "It returns 5 for the second one and it should be 5." });
  let reading = last(s);
  assert.equal(reading.reply!.basis, "prepared");
  assert.match(reading.reply!.text, /returned 0 for coldest\(\[5, 9, 6\]\), not 5/);
  assert.match(reading.reply!.text, /lowest = 0/);
  assert.equal(reading.reply!.cases[1]!.returned, "0");
  entry = await record(s.id);
  assert.deepEqual(entry.observations.map((o) => o.kind), ["observed"]);
  assert.match(entry.observations[0]!.text, /differed from what it returned/);
  assert.equal(entry.observations[0]!.turnId, reading.id);

  assert.equal(calls.tutor, before, "plainly stated values are read without a model call");
  // Identical code, a learner who already sees the bug: confirmed in a sentence, no difficulty recorded.
  const sees = await learner();
  let t = await open(sees, "coldest");
  t = await act(sees, t, "hint", { draft: zero });
  assert.equal(last(t).reply!.kind, "predict");
  t = await act(sees, t, "ask", { message: "It returns 0 but it should be 5." });
  assert.match(last(t).reply!.text, /you have found the disagreement/);
  assert.notEqual(last(t).reply!.text, reading.reply!.text);
  let seen = (await learningRecord(sees)).entries.find((e) => e.sessionId === t.id)!;
  assert.deepEqual(seen.observations.map((o) => o.kind), ["recognized"]);

  // Identical code, a learner who thinks the wrong output is right: the requirement reading.
  const thinks = await learner();
  let u = await open(thinks, "coldest");
  u = await act(thinks, u, "hint", { draft: zero });
  u = await act(thinks, u, "ask", { message: "It returns 0 and it should be 0." });
  assert.match(last(u).reply!.text, /The task's answer for that input is 5/);
  assert.match(last(u).reply!.text, /which inputs does the task allow/);

  // A prediction that does not state a value leaves the question open; the results are shown without a reading.
  const vague = await learner();
  let v = await open(vague, "coldest");
  v = await act(vague, v, "hint", { draft: zero });
  v = await act(vague, v, "ask", { message: "I predict something small." });
  assert.match(last(v).reply!.text, /Here is what your code returned/, "only the real results are shown");
  assert.equal(last(v).reply!.cases[1]!.returned, "0");
  assert.deepEqual(
    (await learningRecord(vague)).entries.find((e) => e.sessionId === v.id)!.observations.map((o) => o.kind),
    ["unconfirmed"],
  );

  // The draft changes after the question: the earlier probe is not read against the new code.
  const edits = await learner();
  let w = await open(edits, "coldest");
  w = await act(edits, w, "hint", { draft: zero });
  w = await act(edits, w, "ask", { draft: `${zero}\n# changed`, message: "It returns 5 and it should be 5." });
  assert.notEqual(last(w).reply!.basis, "prepared");
  assert.deepEqual(
    (await learningRecord(edits)).entries.find((e) => e.sessionId === w.id)!.observations.map((o) => o.kind),
    ["unconfirmed"],
  );

  // A different mistake on the same problem brings the other entry, with a different contrast and trace.
  const other = await learner();
  let x = await open(other, "coldest");
  x = await act(other, x, "hint", { draft: early });
  assert.equal(last(x).reply!.kind, "predict");
  assert.equal(last(x).reply!.cases[1]!.input, "coldest([8, 7, 2])");
  assert.notEqual(last(x).reply!.cases[1]!.input, probe.reply!.cases[1]!.input);
  x = await act(other, x, "ask", { message: "It returns 2 and it should be 2." });
  assert.match(last(x).reply!.text, /stop at “return r”/);
  const otherEntry = (await learningRecord(other)).entries.find((e) => e.sessionId === x.id)!;
  assert.match(otherEntry.observations[0]!.text, /Decide when the evidence is enough to return/);
  assert.match(entry.observations[0]!.text, /Choose an initial value/);

  // No match: a wrong draft that fits neither entry gets the ordinary hint flow.
  const none = await learner();
  let y = await open(none, "coldest");
  y = await act(none, y, "hint", { draft: exercise("coldest").drafts.skipsLast! });
  assert.equal(last(y).reply!.kind, "hint");
  assert.ok(
    (await learningRecord(none)).entries
      .find((e) => e.sessionId === y.id)!
      .observations.every((o) => !/Choose an initial value|Decide when the evidence/.test(o.text)),
  );

  // Correct lookalikes are never flagged: a valid early return, and a second hint does not probe twice.
  const fine = await learner();
  let z = await open(fine, "allPaid");
  z = await act(fine, z, "check", { draft: exercise("allPaid").drafts.correct! });
  assert.equal(last(z).reply!.assessment!.output, "passed");
  assert.deepEqual(
    (await learningRecord(fine)).entries.find((e) => e.sessionId === z.id)!.observations.map((o) => o.kind),
    ["unaided"],
  );
  let hasty = await open(await learner(), "allPaid");
  const hastyOwner = learners.at(-1)!;
  hasty = await act(hastyOwner, hasty, "hint", { draft: exercise("allPaid").drafts.hasty! });
  assert.equal(last(hasty).reply!.kind, "predict");
  hasty = await act(hastyOwner, hasty, "hint");
  assert.equal(last(hasty).reply!.kind, "hint", "the second hint changes tactic instead of repeating the probe");

  // With the library switched off the same request takes the ordinary path; nothing else changes.
  process.env.EXPLAINIT_DIAGNOSIS_LIBRARY = "off";
  try {
    const off = await learner();
    let o = await open(off, "coldest");
    o = await act(off, o, "ask", { draft: `${zero}\n`, message: "Is lowest = 0 valid Python? Only answer that." });
    assert.equal(last(o).reply!.kind, "answer");
    o = await act(off, o, "check");
    assert.equal(last(o).reply!.assessment!.output, "failed");
    o = await act(off, o, "hint");
    assert.equal(last(o).reply!.kind, "hint");
    assert.ok(
      (await learningRecord(off)).entries
        .find((e) => e.sessionId === o.id)!
        .observations.every((ob) => !/Choose an initial value/.test(ob.text)),
    );
  } finally {
    delete process.env.EXPLAINIT_DIAGNOSIS_LIBRARY;
  }
  GetLearningRecordResponse.parse(await learningRecord(owner));
}

async function reliability() {
  const a = await learner(),
    boundary = exercise("boundary");
  let s = await open(a, "boundary");
  // F01: provider throttling, timeout-like transport failure and the application cap are told apart.
  handlers.tutor = () =>
    Response.json(
      {
        error: {
          message: "Temporarily throttled by provider",
          metadata: { provider_name: "Fixture" },
        },
      },
      { status: 429, headers: { "Retry-After": "30" } },
    );
  s = await act(a, s, "ask", {
    draft: boundary.drafts.midpoint!,
    message: "is my loop condition right?",
  });
  assert.equal(last(s).status, "retryable");
  assert.equal(last(s).retryAfter, "30");
  assert.match(last(s).notice ?? "", /provider is limiting/);
  assert.equal(s.draft, boundary.drafts.midpoint);
  handlers.tutor = () => {
    throw new TypeError("fetch failed");
  };
  s = await act(a, s, "ask", { message: "what should I look at?" });
  assert.match(last(s).notice ?? "", /could not be reached/);
  handlers.tutor = undefined;
  await freeBudget(a);
  s = await act(a, s, "ask", { message: "what is a list?", keepBudget: true });
  s = await act(a, s, "ask", {
    message: "what is an index?",
    keepBudget: true,
  });
  s = await act(a, s, "ask", {
    message: "what does occurrence mean?",
    keepBudget: true,
  });
  assert.equal(last(s).status, "retryable");
  assert.match(last(s).notice ?? "", /request limit/);
  assert.ok(Number(last(s).retryAfter) > 0, "the app cap gives a retry time");
  // A check under the same cap still reports what running the code showed.
  s = await act(a, s, "check", { keepBudget: true });
  assert.equal(last(s).status, "delivered");
  assert.equal(last(s).reply?.basis, "evidence");
  // F02: malformed, blank and schema-valid-but-unusable replies never reach the student; retries are bounded.
  const retryId = randomUUID();
  handlers.tutor = () => "this is not json";
  s = await act(a, s, "ask", {
    message: "tell me about my loop",
    turnId: retryId,
  });
  assert.equal(last(s).status, "retryable");
  handlers.tutor = () => ({});
  s = await act(a, s, "ask", {
    message: "tell me about my loop",
    turnId: retryId,
  });
  handlers.tutor = () => ({
    ...scriptedTutor({ student: {}, plan: {} }),
    move: "answer",
    text: "",
  });
  s = await act(a, s, "ask", {
    message: "tell me about my loop",
    turnId: retryId,
  });
  assert.equal(
    last(s).status,
    "failed",
    "after three tries the turn stops offering retry",
  );
  handlers.tutor = undefined;
  s = await act(a, s, "ask", {
    message: "tell me about my loop",
    turnId: retryId,
  });
  assert.equal(s.turns.filter((t) => t.id === retryId).length, 1);
  assert.equal(last(s).status, "failed");
  assert.equal(
    s.turns.every((t) => t.status !== "delivered" || t.reply),
    true,
  );

  // F04: two tabs. The second tab's stale write is refused, and a late reply about older code is not a verdict on newer code.
  const b = await learner();
  let t = await open(b, "boundary");
  const tabB = t;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  handlers.tutor = async (data) => {
    await gate;
    return scriptedTutor(data);
  };
  await freeBudget(b);
  const slowCheck = submitTurn(b, t.id, {
    turnId: randomUUID(),
    revision: t.revision,
    draft: boundary.drafts.twoSearches!,
    action: "check",
    message: "",
    selection: null,
    input: "",
    stepIndex: null,
  });
  await pause(1500);
  t = await getSession(b, t.id);
  assert.equal(last(t).status, "pending");
  await assert.rejects(
    act(b, tabB, "run", { draft: "tab b text", input: "" }),
    is409,
  );
  await assert.rejects(
    act(b, t, "ask", { message: "another question while one is pending" }),
    is409,
  );
  t = await saveDraft(b, t.id, boundary.drafts.midpoint!, t.revision);
  release();
  t = await slowCheck;
  handlers.tutor = undefined;
  assert.equal(last(t).fromEarlierDraft, true);
  assert.equal(
    t.stage,
    "working",
    "a reply about the earlier draft does not mark the newer draft solved",
  );
  assert.equal(t.draft, boundary.drafts.midpoint);

  // F05: another account cannot read the session, its drafts or its plan.
  const c = await learner();
  await assert.rejects(
    getSession(c, t.id),
    (e: unknown) => e instanceof AppError && e.status === 404,
  );
  await assert.rejects(
    turnDraft(c, t.id, last(t).id),
    (e: unknown) => e instanceof AppError && e.status === 404,
  );
  assert.equal((await learningRecord(c)).entries.length, 0);
  const before = calls.plan;
  await open(c, "boundary");
  assert.equal(
    calls.plan - before,
    1,
    "a private plan is not shared between accounts",
  );

  // F06: a turn and a plan interrupted by a restart become retryable, and the draft is kept.
  await pool.query(
    "UPDATE tutor_turns SET status='pending',reply=NULL,evidence=$2 WHERE session_id=$1 AND id=$3",
    [
      t.id,
      JSON.stringify({
        tries: 1,
        startedAt: new Date(Date.now() - 600_000).toISOString(),
      }),
      last(t).id,
    ],
  );
  t = await getSession(b, t.id);
  assert.equal(last(t).status, "retryable");
  assert.match(last(t).notice ?? "", /interrupted/);
  t = await act(b, t, "check", { turnId: last(t).id });
  assert.equal(last(t).status, "delivered");
  await pool.query(
    "UPDATE tutor_plans SET status='preparing',started_at=now()-interval '1 hour' WHERE owner_id=$1",
    [b],
  );
  t = await getSession(b, t.id);
  assert.deepEqual([t.plan.status, t.plan.retryable], ["failed", true]);
  await freeBudget(b);
  t = await ready(b, (await retryPlan(b, t.id)).id);
  assert.equal(t.plan.status, "ready");
  // A failed preparation is explicit and retryable; the editor and runner keep working meanwhile.
  const d = await learner();
  handlers.plan = () =>
    Response.json({ error: { message: "Upstream error" } }, { status: 502 });
  let u = await ready(
    d,
    (
      await startSession(d, {
        submissionId: (await confirmSubmission(d, exercise("merge").text)).id,
      })
    ).id,
  );
  handlers.plan = undefined;
  assert.deepEqual([u.plan.status, u.plan.retryable], ["failed", true]);
  u = await act(d, u, "run", {
    draft: exercise("merge").drafts.pairwise!,
    input: "merge3([1], [0], [2])",
  });
  assert.equal(last(u).reply?.run?.returned, "[0, 1, 2]");
  await freeBudget(d);
  u = await ready(d, (await retryPlan(d, u.id)).id);
  assert.equal(u.plan.status, "ready");
}

async function legacy() {
  // F07: a session written by the earlier build loads, is shown honestly, and can continue.
  const a = await learner(),
    id = randomUUID(),
    text = exercise("vowels").text;
  const old = {
    pack: null,
    reference: { status: "ready", note: "" },
    reveals: { steps: 2, why: [1], full: false, concept: true },
    help: ["concept", "step", "feedback"],
    attempts: [
      {
        revision: 1,
        result: "contradicted",
        helpBefore: ["concept"],
        assistedBefore: true,
      },
    ],
    observation: null,
    followUp: {
      status: "none",
      target: null,
      taskId: null,
      note: "",
      generated: null,
    },
    prior: {
      solutionSeen: false,
      earlierAttempts: 0,
      parentSteps: 0,
      earlierHelp: [],
    },
    clarified: false,
  };
  await pool.query(
    `INSERT INTO tutor_sessions(id,owner_id,kind,attempt,mode,stage,problem_text,draft,revision,state) VALUES($1,$2,'original',1,'steps','working',$3,'count = 0',1,$4)`,
    [id, a, text, JSON.stringify(old)],
  );
  await pool.query(
    `INSERT INTO tutor_turns(id,session_id,owner_id,seq,revision,kind,status,request,reply,completed_at) VALUES
    ('old-1',$1,$2,1,1,'reveal','delivered',$3,$4,now()),('old-2',$1,$2,2,1,'ask','unavailable',$5,$6,now()),('old-3',$1,$2,3,1,'ask','stale',$5,NULL,now())`,
    [
      id,
      a,
      JSON.stringify({ help: "step" }),
      JSON.stringify({
        action: "reveal_step",
        text: "Step 1",
        scope: null,
        assessment: "not_assessed",
        basis: "reviewed",
        steps: [{ index: 1, show: "Start a counter.", code: "count = 0" }],
      }),
      JSON.stringify({ message: "is this right?", help: null }),
      JSON.stringify({ notice: "The tutor couldn't finish answering." }),
    ],
  );
  await freeBudget(a);
  let s = await ready(a, id);
  StartTutorSessionResponse.parse(s);
  assert.equal(s.legacy, true);
  assert.equal(s.draft, "count = 0");
  assert.deepEqual(
    s.turns.map((t) => t.status),
    ["delivered", "failed", "superseded"],
  );
  assert.equal(s.turns[0]!.reply?.kind, "legacy");
  assert.equal(s.turns[0]!.reply?.steps[0]?.action, "Start a counter.");
  assert.equal(
    s.plan.status,
    "ready",
    "an older session gets a plan the first time it is opened",
  );
  const record = await learningRecord(a);
  assert.ok(
    record.entries[0]!.notes.some((n) => /earlier version of this app/.test(n)),
  );
  assert.deepEqual(record.entries[0]!.help, [
    "a concept explanation",
    "a worked step",
  ]);
  s = await act(a, s, "check", { draft: exercise("vowels").drafts.lowerOnly! });
  assert.equal(last(s).reply?.assessment?.output, "failed");
  assert.equal(last(s).reply?.cases[0]?.input, 'count_vowels("Echo")');
}

async function withoutModel() {
  // No provider key: nothing is invented. Reviewed plans, running code and executed checks still work.
  const key = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    const a = await learner();
    let s = await ready(
      a,
      (await startSession(a, { problemId: "greatest-in-list" })).id,
    );
    assert.equal(s.runtime.ai, false);
    assert.equal(s.plan.status, "ready");
    s = await act(a, s, "check", {
      draft:
        "def greatest(nums):\n    best = 0\n    for n in nums:\n        if n > best:\n            best = n\n    return best\n",
    });
    assert.equal(last(s).reply?.basis, "evidence");
    assert.equal(last(s).reply?.assessment?.verdict, "none");
    assert.equal(last(s).reply?.cases[0]?.outcome, "mismatch");
    s = await act(a, s, "ask", { message: "is this right?" });
    assert.equal(last(s).status, "failed");
    assert.match(last(s).notice ?? "", /not configured/);
    s = await act(a, s, "step");
    assert.equal(s.steps.shown.length, 1);
    const b = await learner();
    const unseen = await ready(
      b,
      (
        await startSession(b, {
          submissionId: (await confirmSubmission(b, exercise("campus").text))
            .id,
        })
      ).id,
    );
    assert.deepEqual(
      [unseen.plan.status, unseen.plan.retryable],
      ["failed", false],
    );
    assert.match(unseen.plan.note, /not configured/);
  } finally {
    process.env.OPENROUTER_API_KEY = key;
  }
}

async function competitionPrototype() {
  const owner = await learner();
  let s = await open(owner, "boundary");
  const boundary = exercise("boundary");

  // 1. Scoped hint: selected line and typed message are carried into Give me a hint and
  //    reviewed to keep the student's key decision open.
  let seenHintPayload: any = null;
  handlers.tutor = (data: any) => {
    seenHintPayload = data;
    return {
      move: "hint",
      text: "Look at your selected line `hi = len(values) - 1`. Trace your loop by hand on `[3, 3, 3, 3]` with target `3` and note what `lo` and `hi` become after the first match.",
      scope: "selected line hint",
      quote: "hi = len(values) - 1",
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
    };
  };
  handlers.hintReview = () => ({
    verdict: "useful",
    tactic: "prediction",
    learner_still_decides: "how to continue narrowing toward the boundary after seeing the target",
  });
  s = await act(owner, s, "hint", {
    draft: boundary.drafts.midpoint!,
    message: "Is this bound causing my bug?",
    selection: { source: "draft", text: "hi = len(values) - 1", line: 2 },
  });
  handlers.tutor = undefined;
  handlers.hintReview = undefined;
  assert.equal(seenHintPayload?.student?.selection?.text, "hi = len(values) - 1", "selected line reaches the model on Give me a hint");
  assert.equal(seenHintPayload?.student?.message, "Is this bound causing my bug?", "typed message reaches the model on Give me a hint");
  assert.equal(last(s).reply?.kind, "hint");

  // Solve original so follow-up opens.
  s = await act(owner, s, "check", { draft: boundary.drafts.twoSearches! });
  assert.equal(s.followUp.status, "available");

  // 2. Follow-up recovery: failed proposal (too few verified cases, original solution still passes
  //    those cases, shortcut fails only by error) -> malformed retry -> successful compact repair.
  const twoParamFollow = {
    variant: {
      title: "Range of values at least a threshold",
      prompt:
        "Given a sorted list of sensor readings `readings` and a threshold `limit`, write `threshold_span(readings, limit)` that returns `(first, last)` for the first and last indices where `readings[i] >= limit`, or `(-1, -1)` if no reading reaches `limit`. Run in O(log n) time.\nExample: `threshold_span([1, 3, 5, 7], 4)` returns `(2, 3)`.",
      same: "Finding a boundary in sorted data requires continuing the search past a match instead of stopping at the first hit.",
      changed: "Searches for all values >= limit rather than values equal to a target.",
      shortcut: "Return as soon as one index >= limit is found.",
      shortcut_code:
        "def threshold_span(readings, limit):\n    for i, x in enumerate(readings):\n        if x >= limit:\n            return (i, i)\n    return (-1, -1)\n",
      new_prerequisites: [] as string[],
    },
    plan: {
      ...FOLLOW_UPS.good.plan,
      title: "Range of values at least a threshold",
      summary: "Return (first, last) indices of entries >= limit in a sorted list, or (-1, -1).",
      entry: { name: "threshold_span", params: ["readings", "limit"] },
      reference:
        "def threshold_span(readings, limit):\n    lo, hi = 0, len(readings)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if readings[mid] >= limit:\n            hi = mid\n        else:\n            lo = mid + 1\n    return (lo, len(readings) - 1) if lo < len(readings) else (-1, -1)\n",
      oracle:
        "def threshold_span(readings, limit):\n    idx = [i for i, x in enumerate(readings) if x >= limit]\n    return (idx[0], idx[-1]) if idx else (-1, -1)\n",
      cases: [
        { args: "([1, 3, 5, 7], 4)", expected: "(2, 3)", source: "statement" as const, purpose: "threshold between entries; differs from equality" },
        { args: "([2, 2, 2], 2)", expected: "(0, 2)", source: "derived" as const, purpose: "all equal" },
        { args: "([1, 2, 3], 4)", expected: "(-1, -1)", source: "derived" as const, purpose: "none reach limit" },
        { args: "([1, 2, 5, 6, 8], 5)", expected: "(2, 4)", source: "derived" as const, purpose: "multiple values above limit" },
        { args: "([], 1)", expected: "(-1, -1)", source: "derived" as const, purpose: "empty list" },
        { args: "([5], 3)", expected: "(0, 0)", source: "derived" as const, purpose: "single entry above limit" },
      ],
      scaling: { args: "(list(range(n)), n)", sizes: [1000, 8000, 64000] },
    },
  };
  const badInitial = {
    variant: {
      ...twoParamFollow.variant,
      shortcut_code: "def threshold_span(readings, limit):\n    return 1 / 0\n",
    },
    plan: {
      ...twoParamFollow.plan,
      // Only two cases where boundary's equality reference also returns the exact same tuple!
      cases: [
        { args: "([2, 2, 2], 2)", expected: "(0, 2)", source: "derived" as const, purpose: "all equal" },
        { args: "([1, 2, 3], 4)", expected: "(-1, -1)", source: "derived" as const, purpose: "absent" },
      ],
    },
  };
  let followCalls = 0;
  let repairCalls = 0;
  let repairPayloadAfterMalformed: any = null;
  handlers.follow = () => {
    followCalls++;
    return badInitial;
  };
  handlers.followRepair = (data: any) => {
    repairCalls++;
    if (repairCalls === 1) return { broken_shape: true };
    repairPayloadAfterMalformed = data;
    return {
      reference: twoParamFollow.plan.reference,
      oracle: twoParamFollow.plan.oracle,
      cases: twoParamFollow.plan.cases,
      shortcut_code: twoParamFollow.variant.shortcut_code,
    };
  };
  await freeBudget(owner);
  const child = await startFollowUp(owner, s.id);
  handlers.follow = undefined;
  handlers.followRepair = undefined;
  assert.equal(followCalls, 1, "initial proposal sent once");
  assert.equal(repairCalls, 2, "compact repair used for both retry after failure and retry after malformed output");
  assert.equal(child.kind, "followup", "generated exercise published only after passing checks");
  assert.ok(repairPayloadAfterMalformed?.prompt === twoParamFollow.variant.prompt, "preserved last readable proposal prompt across malformed retry");
  assert.ok(Array.isArray(repairPayloadAfterMalformed?.previous_format_errors) && repairPayloadAfterMalformed.previous_format_errors.length > 0, "carried format errors from malformed retry");
  assert.ok(
    Array.isArray(repairPayloadAfterMalformed?.defects) &&
      repairPayloadAfterMalformed.defects.some((d: string) => /original problem passes every test case/i.test(d)) &&
      repairPayloadAfterMalformed.defects.some((d: string) => /only fails by raising an error/i.test(d)),
    "preserved exact checker feedback across malformed retry",
  );

  // 3. Follow-up wording stays fixed in the API during independent practice.
  await assert.rejects(
    () => updateProblem(owner, child.id, { text: "Write def f(x): return x" }),
    (err: any) => err instanceof AppError && err.status === 409 && err.classification === "followup_fixed",
    "follow-up wording cannot be edited during independent practice",
  );

  // 4. Regression checks: strip stray missing_starter on follow-ups, normalize long quotes, and keep passing growth messaging consistent.
  assert.ok(followJsonSchema && typeof followJsonSchema === "object", "followJsonSchema compiles cleanly with preprocess");
  const lines = (src: string) => src.split("\n").map((text) => ({ indent: 0, text: text.trimStart() }));
  const strayMissingStarter = followSchema.safeParse({
    variant: {
      title: twoParamFollow.variant.title,
      prompt: twoParamFollow.variant.prompt,
      same: twoParamFollow.variant.same,
      changed: twoParamFollow.variant.changed,
      shortcut: twoParamFollow.variant.shortcut,
      shortcut_code: lines(twoParamFollow.variant.shortcut_code),
      new_prerequisites: [],
      terms: [],
    },
    plan: {
      ...twoParamFollow.plan,
      missing_starter: ["bad", "starter", "entries", "too_many", 123],
      reference: lines(twoParamFollow.plan.reference),
      oracle: lines(twoParamFollow.plan.oracle),
      steps: twoParamFollow.plan.steps.map((st) => ({ ...st, code: lines(st.code) })),
    },
  });
  assert.equal(strayMissingStarter.success, true, "stray missing_starter on generated follow-up is stripped cleanly");

  const longQuote = `${"x = 1 + ".repeat(40)}y\nsecond_line_extra`;
  const turnCtx: TurnContext = {
    problem: boundary.text,
    plan: boundary.plan,
    dependable: true,
    check: {
      executable: true,
      referenceOk: true,
      cases: boundary.plan.cases.map((tc, i) => ({
        id: `c${i + 1}`,
        args: tc.args ?? "",
        expected: tc.expected ?? "",
        source: tc.source,
        purpose: tc.purpose,
        status: "verified" as const,
        note: "",
      })),
      conflicts: [],
      error: null,
    },
    evidence: {
      ran: true,
      reason: null,
      syntax: { ok: true, line: null, message: null },
      functions: [{ name: boundary.plan.entry!.name, params: boundary.plan.entry!.params }],
      entryFound: true,
      setupError: null,
      total: 1,
      passed: 0,
      failing: [{ id: "c1", status: "ok", returned: "-1", printed: "", error: null, match: false }],
      results: [{ id: "c1", status: "ok", returned: "-1", printed: "", error: null, match: false }],
      growth: null,
      growthVerdict: "within",
    },
    action: "hint",
    message: "Hint on my line",
    selection: "",
    draft: boundary.drafts.midpoint!,
    stepsShown: 0,
    fullShown: false,
    noCode: false,
    followUp: false,
    hasPendingPrediction: false,
    lastMove: null,
  };
  const validatedLongQuote = validateTutor(
    {
      move: "hint",
      text: "Trace what happens to the upper index after a mismatch.",
      scope: "s".repeat(150),
      quote: longQuote,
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
    },
    turnCtx,
  );
  assert.equal(validatedLongQuote.ok, true, "oversized quote and scope are normalized before tutorSchema check");
  if (validatedLongQuote.ok) {
    assert.ok(validatedLongQuote.output.quote.length <= 240 && !validatedLongQuote.output.quote.includes("\n"));
    assert.ok(validatedLongQuote.output.scope.length <= 120);
  }
  const withinEvidence = evidenceOnly({ ...turnCtx, action: "check" }, false);
  assert.ok(
    withinEvidence && !/That was not judged here/.test(withinEvidence.text),
    "evidenceOnly omits 'That was not judged here' when growthVerdict is within",
  );
}

async function cleanup() {
  globalThis.fetch = nativeFetch;
  for (const owner of learners) {
    await pool.query("DELETE FROM tutor_turns WHERE owner_id=$1", [owner]);
    await pool.query("DELETE FROM tutor_sessions WHERE owner_id=$1", [owner]);
    await pool.query("DELETE FROM tutor_plans WHERE owner_id=$1", [owner]);
    await pool.query("DELETE FROM inference_requests WHERE author_id=$1", [
      owner,
    ]);
    await pool.query("DELETE FROM submissions WHERE owner_id=$1", [owner]);
    await pool.query("DELETE FROM learners WHERE id=$1", [owner]);
  }
}

async function main() {
  installProvider();
  const groups: [string, () => Promise<void>][] = [
    ["intake and preparation", intake],
    ["false clarification", falseClarification],
    ["class scenario repair", classScenarioRepair],
    ["typed reveals", typedReveals],
    ["retry a limited plan", recoverLimitedPlan],
    ["workspace actions", actions],
    ["conversations", conversations],
    ["evidence and assessment", evidence],
    ["independent practice and record", followUps],
    ["reliability and privacy", reliability],
    ["diagnosis library", library],
    ["skill timeline", skillTimeline],
    ["recurring hint", recurringHint],
    ["protected hints", protectedHints],
    ["hint revision", hintRevision],
    ["hint revision at the request limit", hintRevisionAtLimit],
    ["preparation recovery", preparationRecovery],
    ["warm spell function", warmSpell],
    ["stamp card class", stampCard],
    ["competition prototype", competitionPrototype],
    ["older sessions", legacy],
    ["no model configured", withoutModel],
  ];
  const only = process.env.ONLY;
  try {
    await seedExamples();
    for (const [name, group] of groups) {
      if (only && !name.includes(only)) continue;
      const began = Date.now();
      await group();
      console.log(`ok: ${name} (${Math.round((Date.now() - began) / 1000)} s)`);
    }
  } finally {
    await cleanup();
  }
  console.log(
    `tutor service checks passed (scripted model, real runner; ${calls.plan} plan, ${calls.tutor} tutor and ${calls.follow} follow-up provider calls)`,
  );
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
