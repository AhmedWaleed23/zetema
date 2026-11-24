import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { ListProblemsResponse, StartTutorSessionResponse } from "@workspace/api-zod";
import { AppError } from "../src/lib/openrouter";
import { presentProblem, confirmSubmission } from "../src/lib/problem-service";
import { REVIEWED_PROBLEMS } from "../src/lib/tutor/bank";
import { startSession, getSession, setMode, saveDraft, prepareReference, submitTurn, reveal, startFollowUp, learningRecord } from "../src/lib/tutor/service";
import { variantDefects } from "../src/lib/tutor/model";

// Service checks against the development database with a replaced fetch.
// Every model reply below is a fixture: none of this is live inference.
const run = `tutor-check-${randomUUID()}`;
const learners: string[] = [], problems: string[] = [];
const model = `${run}:free`;
let completions = 0;
let onCompletion: (body: any) => Promise<unknown | Response> = async () => { throw new Error("unexpected provider call"); };
const nativeFetch = globalThis.fetch;

async function learner() {
  const id = `${run}-${learners.length}`;
  learners.push(id);
  await pool.query("INSERT INTO learners(id,name) VALUES($1,'Isolated verification fixture')", [id]);
  return id;
}
async function problem(data: Record<string, unknown>, owner: string | null = null) {
  const id = `${run}-p${problems.length}`;
  problems.push(id);
  await pool.query("INSERT INTO problems(id,data,shared,owner_id) VALUES($1,$2,$3,$4)", [id, JSON.stringify({ id, tags: [], assumptions: [], checked: false, exampleExplanation: "", ...data }), !owner, owner]);
  return id;
}
const turn = (session: { id: string; revision: number; draft: string }, owner: string, message: string, extra: { draft?: string; help?: any; turnId?: string } = {}) =>
  submitTurn(owner, session.id, { turnId: extra.turnId ?? randomUUID(), revision: session.revision, draft: extra.draft ?? session.draft, message, help: extra.help ?? null });
const last = (session: { turns: any[] }) => session.turns[session.turns.length - 1];
const wire = (session: unknown) => JSON.stringify(StartTutorSessionResponse.parse(session));
const freeBudget = (owner: string) => pool.query("DELETE FROM inference_requests WHERE author_id=$1", [owner]);
const rejects409 = (e: unknown) => e instanceof AppError && e.status === 409;
const HIDDEN = /nums\[0\]|largest = None|if n > largest|real observation|not a guess/;
const say = (output: unknown) => async () => output;
const modelTurn = (over: Record<string, unknown>) => ({ action: "verdict", reply: "Reply.", assessment: "not_assessed", evidence_quote: "", evidence_reason: "", reasoning_target: "choosing the loop bound", target_evidence: "not_assessed", solved: false, ...over });

async function modes(greatest: string) {
  const a = await learner();
  const tried = await startSession(a, { problemId: greatest, mode: "try" });
  assert.equal(tried.turns.length, 0);
  assert.equal(tried.steps.total, null);
  assert.equal(tried.solutionProblemId, null);
  assert.equal(HIDDEN.test(wire(tried)), false, "Let me try: no method, step, concept or reference in the response");
  assert.equal((await startSession(a, { problemId: greatest, mode: "steps" })).id, tried.id, "starting again resumes the same session");

  const b = await learner();
  const concept = await startSession(b, { problemId: greatest, mode: "concept" });
  assert.equal(last(concept).reply.action, "explain_concept");
  assert.equal(concept.steps.revealed.length, 0);
  assert.equal(HIDDEN.test(wire(concept)), false, "Concept leaves the application open");
  assert.equal((await setMode(b, concept.id, "concept")).turns.length, 1, "the concept is delivered once");

  const c = await learner();
  let steps = await startSession(c, { problemId: greatest, mode: "steps" });
  assert.equal(steps.steps.total, 4);
  assert.equal(steps.steps.revealed.length, 0);
  steps = await saveDraft(c, steps.id, "my own start", steps.revision);
  const revealId = randomUUID();
  steps = await reveal(c, steps.id, { turnId: revealId, amount: "next" });
  steps = await reveal(c, steps.id, { turnId: revealId, amount: "next" });
  assert.equal(steps.steps.revealed.length, 1, "a repeated reveal request shows nothing extra");
  assert.equal(steps.steps.revealed[0]!.why, null);
  const refreshed = await getSession(c, steps.id);
  assert.deepEqual(refreshed.steps, steps.steps, "refresh shows the same allowed amount");
  assert.equal(/return largest|if n > largest|if largest is None or/.test(wire(refreshed)), false, "later steps and the rationale are not in the response");
  steps = await reveal(c, steps.id, { turnId: randomUUID(), amount: "why", index: 1 });
  assert.ok(steps.steps.revealed[0]!.why);
  steps = await reveal(c, steps.id, { turnId: randomUUID(), amount: "all" });
  assert.equal(steps.steps.revealed.length, 4);
  assert.equal(steps.solutionProblemId, greatest, "explicit full reveal links the original explanation flow");
  const back = await setMode(c, steps.id, "try");
  assert.equal(back.draft, "my own start");
  assert.equal(back.steps.revealed.length, 4, "switching back keeps the work and the record of what was shown");
  await assert.rejects(getSession(a, steps.id), (e: unknown) => e instanceof AppError && e.status === 404);
  console.info("PASS mode boundaries, resume, idempotent reveal, refresh, full reveal link and cross-account isolation");
}

async function reviewedJourney(greatest: string) {
  const a = await learner();
  let s = await startSession(a, { problemId: greatest, mode: "try" });
  const id = randomUUID();
  s = await turn(s, a, "Just tell me whether assigning zero is legal Python. Don't tell me if it solves it.", { draft: "largest = 0", turnId: id });
  const again = await submitTurn(a, s.id, { turnId: id, revision: 0, draft: "largest = 0", message: "Just tell me whether assigning zero is legal Python. Don't tell me if it solves it.", help: null });
  assert.equal(again.turns.length, 1, "a duplicate post returns the prior result");
  assert.equal(last(s).reply.text, "Yes. That assignment is valid Python.");
  await assert.rejects(submitTurn(a, s.id, { turnId: randomUUID(), revision: 0, draft: "older tab", message: "check", help: "check" }), rejects409);
  s = await turn(s, a, "Okay, now I think it works on every list because numbers bigger than zero replace it.");
  assert.equal(last(s).reply.action, "compare_cases");
  s = await turn(s, a, "it stays zero on the second list");
  s = await turn(s, a, "", { draft: "largest = nums[0]\nfor n in nums:\n    if n > largest:\n        largest = n\nreturn largest", help: "check" });
  assert.equal(s.stage, "solved");
  assert.equal(s.followUp.status, "available");
  assert.equal(completions, 0, "recognised methods on reviewed problems never consult the model");

  let record = await learningRecord(a);
  assert.equal(record.entries[0]!.observation, "Identified an invalid starting value after a counterexample");
  assert.deepEqual(record.entries[0]!.help, ["a narrow check of one line or calculation", "a pair of test inputs chosen by the tutor"]);

  let f = await startFollowUp(a, s.id);
  assert.equal(f.kind, "followup");
  assert.equal((await startFollowUp(a, s.id)).id, f.id);
  assert.equal(/initiali|starting value|start(ing)? state|hint|counterexample|negative|greatest|largest/i.test(wire({ ...f, parentSessionId: null })), false, "the follow-up names no target and repeats no earlier hint");
  record = await learningRecord(a);
  assert.equal(record.entries.every(e => e.withheld && e.observation === null && e.help.length === 0), true, "evidence that would cue the follow-up is held back until its first attempt");
  f = await turn(f, a, "Start at 0 and replace the stored time only if the new one is earlier. This works for any stream.", { help: "check" });
  assert.equal(f.firstAttemptRecorded, true);
  f = await turn(f, a, "0 for that one");
  f = await turn(f, a, "Keep the first time, then replace it whenever an earlier one arrives, because the stored time is then always one that was observed.", { help: "check" });
  assert.equal(f.stage, "solved");
  record = await learningRecord(a);
  const follow = record.entries.find(e => e.kind === "followup")!;
  assert.equal(follow.observation, "First attempt on an unfamiliar task used an approach that fails on some allowed inputs");
  assert.ok(follow.notes.some(n => /practice after feedback/.test(n)), "a corrected answer is not reclassified as a first-try success");
  assert.deepEqual(follow.help, [], "the first attempt had no help before it");
  assert.ok(follow.notes.includes("Help shown after the first attempt: a pair of test inputs chosen by the tutor."));
  assert.equal(record.entries.find(e => e.kind === "original")!.observation, "Identified an invalid starting value after a counterexample", "the original stays assisted");

  // Reopening the same follow-up cannot manufacture a fresh first attempt.
  const repeat = await startSession(a, { restartOf: f.id, mode: "try" });
  assert.equal(repeat.attempt, 2);
  assert.equal(repeat.priorExposure.earlierAttempts, 1);
  await turn(repeat, a, "Start with 1440, which is later than any allowed time, and keep the earlier of the stored time and each event.", { help: "check" });
  const repeated = (await learningRecord(a)).entries.find(e => e.sessionId === repeat.id)!;
  assert.ok(/on a repeated task/.test(repeated.observation!) && repeated.notes.some(n => /repeat and not a fresh first attempt/.test(n)));

  const b = await learner();
  assert.deepEqual((await learningRecord(b)).entries, [], "another account sees none of this");
  await assert.rejects(startFollowUp(b, s.id), (e: unknown) => e instanceof AppError && e.status === 404);

  // Independent follow-up after an unassisted original; and help on the follow-up is counted only when delivered.
  const c = await learner();
  let o = await startSession(c, { problemId: greatest, mode: "try" });
  o = await turn(o, c, "I store nothing at first. On the first integer I store it. After that I replace it whenever a larger integer arrives. I return the stored value.");
  assert.equal(o.stage, "solved");
  let t = await startFollowUp(c, o.id);
  t = await turn(t, c, "Start with 1440, which is later than any allowed time, and keep the earlier of the stored time and each event.", { help: "check" });
  const independent = await learningRecord(c);
  assert.equal(independent.entries.find(e => e.kind === "followup")!.observation, "Chose a valid starting state on an unfamiliar task without a hint here");
  assert.equal(independent.entries.find(e => e.kind === "original")!.observation, "Chose a valid starting state on this task without help from this app");

  const d = await learner();
  let od = await startSession(d, { problemId: greatest, mode: "try" });
  od = await turn(od, d, "best = None, store the first number, replace when a larger one arrives, return best");
  let td = await startFollowUp(d, od.id);
  td = await turn(td, d, "", { help: "concept" });
  td = await turn(td, d, "Keep the first time, replace it when an earlier one arrives, since the stored time is always a real observation.", { help: "check" });
  assert.equal((await learningRecord(d)).entries.find(e => e.kind === "followup")!.observation, "Chose a valid starting state on an unfamiliar task after a concept explanation");

  // Fading through the service: one step was shown on the original, so the matching step is first handed back.
  const e = await learner();
  let oe = await startSession(e, { problemId: greatest, mode: "steps" });
  oe = await reveal(e, oe.id, { turnId: randomUUID(), amount: "next" });
  oe = await turn(oe, e, "", { draft: "largest = nums[0]\nfor n in nums:\n    if n > largest:\n        largest = n\nreturn largest", help: "check" });
  assert.equal(oe.stage, "solved");
  assert.equal((await learningRecord(e)).entries[0]!.observation, "Chose a valid starting state on this task after one or more worked steps");
  let te = await startFollowUp(e, oe.id);
  te = await reveal(e, te.id, { turnId: randomUUID(), amount: "next" });
  assert.equal(te.steps.revealed.length, 0);
  assert.ok(/Try supplying this one yourself first/.test(last(te).reply.text));
  te = await reveal(e, te.id, { turnId: randomUUID(), amount: "next" });
  assert.equal(te.steps.revealed.length, 1, "the app shows the step when asked again");
  // Asking for the full answer on the follow-up is delivered help, so the attempt after it is not independent.
  te = await reveal(e, te.id, { turnId: randomUUID(), amount: "all" });
  te = await turn(te, e, "Keep the first time, replace it when an earlier one arrives, because the stored time is always a real observation.", { help: "check" });
  assert.equal((await learningRecord(e)).entries.find(x => x.kind === "followup")!.observation, "Chose a valid starting state on an unfamiliar task after one or more worked steps, the full worked solution");

  // A valid route that never makes the targeted decision: completed, reasoning not assessed.
  const f2 = await learner();
  let of = await startSession(f2, { problemId: greatest, mode: "try" });
  of = await turn(of, f2, "", { draft: "from functools import reduce\nreturn reduce(lambda a, b: a if a > b else b, nums)", help: "check" });
  assert.equal(of.stage, "solved");
  assert.equal((await learningRecord(f2)).entries[0]!.observation, "Completed the task by a route that did not call for choosing a starting state; that reasoning was not assessed");

  const tutorOnly = await pool.query(`SELECT (SELECT count(*)::int FROM explanations WHERE author_id=ANY($1::text[])) explanations,
    (SELECT count(*)::int FROM publication_awards WHERE author_id=ANY($1::text[])) awards,
    (SELECT count(*)::int FROM helpful_votes WHERE author_id=ANY($1::text[]) OR voter_id=ANY($1::text[])) votes`, [[a, b, c, d, e, f2]]);
  assert.deepEqual(tutorOnly.rows[0], { explanations: 0, awards: 0, votes: 0 }, "tutor completion creates no post, vote, eligible review or XP");
  console.info("PASS reviewed journey through the service: scoped check, counterexample, repair, follow-up with separate first attempt, deferred and private record, repeat exposure, help accounting, no publication side effects");
}

async function learnerFollowUps(greatest: string) {
  const owner = await learner();
  const problemText = "Write a Python function longest_alternating_run(nums) that returns the starting index and length of the longest contiguous run whose adjacent integers alternate between even and odd. Break ties by choosing the earliest run. Return (-1, 0) for an empty list.";
  const submission = await confirmSubmission(owner, problemText);
  const draft = "def longest_alternating_run(nums):\n    if not nums: return (-1, 0)";
  const pending = await startSession(owner, { submissionId: submission.id, mode: "try" });
  completions = 0;
  let practice = await turn(pending, owner, "we define the function first and we give one input which is supposed to be a list?", { draft });
  assert.equal(last(practice).reply.scope, "Function input only");
  assert.equal(last(practice).reply.text, "Yes. nums is the one parameter, and it receives a list.");
  assert.equal(practice.firstAttemptRecorded, false);
  assert.deepEqual(practice.steps.revealed, []);
  assert.equal(completions, 0);

  const followUp = "Only tell me whether that guard runs when the list is empty.";
  onCompletion = async () => { throw new DOMException("fixture timeout", "TimeoutError"); };
  practice = await turn(practice, owner, followUp);
  const saved = StartTutorSessionResponse.parse(await getSession(owner, practice.id));
  assert.equal(last(saved).status, "unavailable");
  assert.equal(last(saved).reply, null);
  assert.match(last(saved).notice, /work is saved/i);
  assert.equal(last(saved).message, followUp);
  assert.equal(last(saved).revision, saved.revision);
  assert.equal(saved.draft, draft);
  assert.deepEqual((await pool.query("SELECT state->'help' AS help FROM tutor_sessions WHERE id=$1", [saved.id])).rows[0].help, ["scoped_check"]);
  assert.equal(completions, 1);
  onCompletion = async (body) => {
    const { untrusted_data: request } = JSON.parse(body.messages[1].content);
    assert.equal(request.learner_message, followUp);
    assert.equal(request.learner_attempt, draft);
    return modelTurn({ action: "check_move", reply: "Yes. An empty list makes that condition true." });
  };
  practice = await turn(saved, owner, last(saved).message);
  assert.equal(last(practice).reply.basis, "model");
  assert.equal(practice.draft, draft);
  assert.equal(completions, 2);

  let reviewed = await startSession(owner, { problemId: greatest, mode: "try" });
  reviewed = await turn(reviewed, owner, "", {
    draft: "def greatest(nums):\n    max = 0\n    for i in nums:\n        if i > max:\n            max = i\n    return max", help: "check",
  });
  assert.equal(last(reviewed).reply.action, "compare_cases");
  reviewed = await turn(reviewed, owner, "I am not getting why is it wrong");
  assert.equal(last(reviewed).reply.action, "test_method");
  assert.match(last(reviewed).reply.text, /\[-8, -3\].*start at 0.*first item/i);
  assert.equal(HIDDEN.test(last(reviewed).reply.text), false);
  assert.deepEqual(reviewed.steps.revealed, []);
  reviewed = await turn(reviewed, owner, "It stays zero on the second list");
  assert.match(last(reviewed).reply.text, /^Right:/);
  assert.equal(completions, 2);
  console.info("PASS learner transcripts: direct input confirmation, follow-up grounded in the same counterexample, and timeout retry with the saved draft");
}

async function modelBoundaries(greatest: string) {
  const a = await learner();
  let s = await startSession(a, { problemId: greatest, mode: "try" });
  const draft = "largest = 0\nfor n in nums:\n    if n > largest:\n        largest = n\nreturn largest";

  completions = 0;
  onCompletion = say({ action: "check_move", reply: "yes" });
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.", { draft });
  assert.equal(completions, 1);
  assert.equal(last(s).reply.assessment, "uncertain");
  assert.ok(/could not be validated/.test(last(s).notice), "malformed output: nothing from the provider is shown");

  await freeBudget(a);
  onCompletion = say(modelTurn({ action: "check_move", reply: "Yes, it visits every element. What happens if every number is negative?", assessment: "supported", evidence_quote: "for n in nums:" }));
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.");
  assert.equal(/negative/.test(wire(s)), false, "a factually correct reply that leaks the edge case is rejected");
  assert.ok(/could not be validated/.test(last(s).notice));

  await freeBudget(a);
  onCompletion = say(modelTurn({ action: "check_move", reply: "Yes. Use largest = nums[0] before the loop and it visits every element.", evidence_quote: "for n in nums:" }));
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.");
  assert.equal(/nums\[0\]/.test(wire({ ...s, draft: "" })), false, "a schema-valid reply that spills the reference line is rejected");

  await freeBudget(a);
  onCompletion = say(modelTurn({ action: "check_move", reply: "Yes. The loop visits each element of nums once.", evidence_quote: "for n in nums:" }));
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.");
  assert.equal(last(s).reply.text, "Yes. The loop visits each element of nums once.");
  assert.equal(last(s).reply.basis, "model");
  assert.equal(s.stage, "working");
  assert.equal(s.firstAttemptRecorded, false, "a narrow check is never a verdict on the algorithm");

  await freeBudget(a);
  onCompletion = async () => Response.json({ error: { message: "Temporarily throttled by provider", metadata: { provider_name: "Fixture" } } }, { status: 429, headers: { "Retry-After": "60" } });
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.", { draft: `${draft}\n# still mine` });
  assert.ok(/provider is limiting requests.*60 seconds/.test(last(s).notice), "throttling is named as a temporary provider limit");
  assert.equal(s.draft, `${draft}\n# still mine`, "the draft is kept");
  assert.equal(last(s).reply.assessment, "uncertain", "a missing provider response never becomes a verdict");

  // Double submit and a newer revision while the provider is still answering.
  await freeBudget(a);
  completions = 0;
  const turnId = randomUUID();
  let duplicate: any, blocked: unknown;
  onCompletion = async () => {
    duplicate = await submitTurn(a, s.id, { turnId, revision: s.revision, draft: s.draft, message: "Only tell me whether my loop visits every element. Nothing else.", help: null });
    blocked = await turn(await getSession(a, s.id), a, "check it", { help: "check" }).catch(e => e);
    await saveDraft(a, s.id, `${s.draft}\n# newer attempt`, s.revision);
    return modelTurn({ action: "check_move", reply: "Yes. The loop visits each element of nums once.", evidence_quote: "for n in nums:" });
  };
  s = await submitTurn(a, s.id, { turnId, revision: s.revision, draft: s.draft, message: "Only tell me whether my loop visits every element. Nothing else.", help: null });
  assert.equal(completions, 1, "a duplicate post makes no extra provider call");
  assert.equal(last(duplicate).status, "pending");
  assert.ok(rejects409(blocked), "one learner turn at a time");
  assert.equal(last(s).status, "stale");
  assert.equal(last(s).reply, null, "a late reply is not attached to a newer attempt");
  assert.ok(s.draft.endsWith("# newer attempt"));
  const helpRows = await pool.query("SELECT state->'help' help FROM tutor_sessions WHERE id=$1", [s.id]);
  assert.deepEqual(helpRows.rows[0].help, ["scoped_check"], "only the one delivered check counts as help; rejected, failed and stale replies do not");

  // Budget: the third uncached request inside a minute is refused by the app, and says so.
  onCompletion = say(modelTurn({ action: "check_move", reply: "Yes.", evidence_quote: "" }));
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.");
  s = await turn(s, a, "Only tell me whether my loop visits every element. Nothing else.");
  assert.ok(/app's request limit/.test(last(s).notice));
  console.info("PASS model boundaries (fixtures): malformed output, hint disguised as a question, reference disclosure, provider throttling, duplicate post, late reply on a newer revision, app budget");
}

async function unseenProblem() {
  const a = await learner();
  const text = "Write a function that returns how many characters in a string are vowels, keeping the largest count seen for any single word aside. Use one loop.";
  const submission = await confirmSubmission(a, text);
  let s = await startSession(a, { submissionId: submission.id, mode: "try" });
  assert.equal(s.reference.status, "pending");
  assert.equal(s.reference.reviewed, false, "an unseen problem is not mapped to reviewed material by keyword");
  assert.equal(s.problem.label, "Your problem");
  s = await saveDraft(a, s.id, "count = 0", s.revision);
  completions = 0;
  onCompletion = say({ title: "Vowel count with a running tally", subject: "programming", tags: ["python", "loops"], assumptions: ["Only a, e, i, o, u count as vowels."],
    steps: [{ index: 1, expression_or_code: "count = 0", action: "Start a counter." }, { index: 2, expression_or_code: "for ch in text:", action: "Visit each character." },
      { index: 3, expression_or_code: "    if ch.lower() in 'aeiou': count += 1", action: "Add one for a vowel because membership in the vowel string is the test." }, { index: 4, expression_or_code: "return count", action: "Return the counter." }],
    final_answer: "return count", uncertainty: false, uncertainty_reason: "" });
  s = await prepareReference(a, s.id);
  assert.equal(s.reference.status, "ready");
  assert.equal(s.draft, "count = 0", "work written before the reference arrived is kept");
  assert.equal(/Vowel count with a running tally|aeiou/.test(wire(s)), false, "neither the generated title nor the reference appears");
  s = await setMode(a, s.id, "steps");
  s = await reveal(a, s.id, { turnId: randomUUID(), amount: "next" });
  s = await reveal(a, s.id, { turnId: randomUUID(), amount: "next" });
  s = await reveal(a, s.id, { turnId: randomUUID(), amount: "next" });
  assert.equal(s.steps.revealed[2]!.show, "Add one for a vowel", "rationale inside an action is held back");
  assert.equal(s.steps.nextContainsAnswer, true);

  await freeBudget(a);
  const attempt = "count = 0\nfor ch in text:\n    if ch in 'aeiouAEIOU':\n        count += 1\nreturn count";
  onCompletion = say(modelTurn({ reply: "That works: every character is tested once against both cases of the vowels.", assessment: "supported", evidence_quote: "This quote is not in the attempt", solved: true }));
  s = await turn(s, a, "", { draft: attempt, help: "check" });
  assert.equal(s.stage, "working", "a model verdict without the learner's own words behind it is withheld");
  assert.equal(last(s).reply.assessment, "uncertain");

  await freeBudget(a);
  onCompletion = say(modelTurn({ reply: "That works: every character is tested once against both cases of the vowels.", assessment: "supported", evidence_quote: "if ch in 'aeiouAEIOU':", target_evidence: "demonstrated", solved: true }));
  s = await turn(s, a, "", { draft: `${attempt}\n`, help: "check" });
  assert.equal(s.stage, "solved", "an unfamiliar correct method is accepted");
  const entry = (await learningRecord(a)).entries[0]!;
  assert.ok(entry.notes.includes("Assessed by a model and not checked by a rule or a person."));

  // Follow-up proposals: defective ones are rejected before display.
  const good = { title: "Shelf labels", prompt: "A warehouse scanner reads product codes one at a time. Report how many codes begin with the letter Q after the last scan, keeping only a constant amount of information.",
    shared_decision: "testing each element once and accumulating", surface_difference: "codes and prefixes instead of characters and vowels", solution: "Keep a counter; add one when a code starts with Q.",
    assumptions: ["Codes are nonempty strings."], check_input: "QA1, B2, Q9", check_output: "2", shortcut: "count every scan", shortcut_input: "QA1, B2", shortcut_output: "2", shortcut_correct_output: "1", acceptable_alternative: "Filter then count." };
  assert.deepEqual(variantDefects(good, text, "choosing the loop bound"), []);
  assert.deepEqual(variantDefects({ ...good, prompt: `${good.prompt} The codes are already sorted.` }, text, "x"), ["trivial_condition"]);
  assert.deepEqual(variantDefects({ ...good, title: "Initialization trick" }, text, "x"), ["names_target"]);
  assert.deepEqual(variantDefects({ ...good, shortcut_output: "1" }, text, "x"), ["shortcut_not_defeated"]);
  assert.deepEqual(variantDefects({ ...good, prompt: text.replace("vowels", "consonants") }, text, "x"), ["near_copy"]);
  await freeBudget(a);
  onCompletion = say({ ...good, prompt: `${good.prompt} The codes are already sorted.` });
  let f = await startFollowUp(a, s.id);
  assert.equal(f.id, s.id);
  assert.equal(f.followUp.status, "unavailable");
  assert.ok(/did not pass its checks/.test(f.followUp.note), "an unreliable follow-up is reported as unavailable, not replaced by an unrelated one");

  const b = await learner();
  const sub = await confirmSubmission(b, text);
  let sb = await startSession(b, { submissionId: sub.id, mode: "try" });
  onCompletion = say({ title: "T", subject: "programming", tags: [], assumptions: [], steps: [{ index: 1, expression_or_code: "return count", action: "Count." }], final_answer: "count", uncertainty: false, uncertainty_reason: "" });
  sb = await prepareReference(b, sb.id);
  await freeBudget(b);
  onCompletion = say(modelTurn({ reply: "That works.", assessment: "supported", evidence_quote: "count += 1", solved: true }));
  sb = await turn(sb, b, "", { draft: "for ch in text: if ch in 'aeiou': count += 1", help: "check" });
  await freeBudget(b);
  let call = 0;
  onCompletion = async () => ++call === 1 ? good : { outputs: ["2", "7"] };
  assert.ok(/could not be confirmed independently/.test((await startFollowUp(b, sb.id)).followUp.note), "an inconsistent answer is rejected by the independent re-solve");

  const c = await learner();
  const subc = await confirmSubmission(c, text);
  let sc = await startSession(c, { submissionId: subc.id, mode: "try" });
  assert.equal(sc.reference.status, "pending", "another learner's private reference is never reused");
  onCompletion = say({ title: "T", subject: "programming", tags: [], assumptions: [], steps: [{ index: 1, expression_or_code: "return count", action: "Count." }], final_answer: "count", uncertainty: false, uncertainty_reason: "" });
  sc = await prepareReference(c, sc.id);
  await freeBudget(c);
  onCompletion = say(modelTurn({ reply: "That works.", assessment: "supported", evidence_quote: "count += 1", solved: true }));
  sc = await turn(sc, c, "", { draft: "for ch in text: if ch in 'aeiou': count += 1", help: "check" });
  await freeBudget(c);
  call = 0;
  onCompletion = async () => ++call === 1 ? good : { outputs: ["2", "1"] };
  const child = await startFollowUp(c, sc.id);
  assert.equal(child.kind, "followup");
  assert.equal(child.problem.text, good.prompt);
  assert.equal(/accumulating|count every scan|Filter then count/.test(wire(child)), false, "the private rationale stays on the server");

  // A version missing a necessary constraint is identified as such and never assessed.
  const d = await learner();
  const vague = await confirmSubmission(d, "Write a function that returns the best score from the list.");
  let sd = await startSession(d, { submissionId: vague.id, mode: "try" });
  onCompletion = say({ title: "Best score", subject: "programming", tags: [], assumptions: [], steps: [], final_answer: "", uncertainty: true, uncertainty_reason: "The problem does not say whether the best score is the highest or the lowest." });
  sd = await prepareReference(d, sd.id);
  assert.equal(sd.reference.status, "needs_clarification");
  assert.ok(/highest or the lowest/.test(sd.reference.note));
  await freeBudget(d);
  onCompletion = say(modelTurn({ reply: "That works.", assessment: "supported", evidence_quote: "return max(scores)", solved: true }));
  sd = await turn(sd, d, "", { draft: "return max(scores)", help: "check" });
  assert.equal(sd.stage, "working");
  assert.equal(last(sd).reply.assessment, "uncertain", "no assessment without a dependable reference");
  console.info("PASS unseen class problem (fixtures): no keyword substitution, try-first before the reference, private reference, step filtering, unquoted verdict withheld, unfamiliar correct method accepted, defective follow-ups rejected, missing constraint identified");
}

async function exposure(greatest: string) {
  const a = await learner();
  await pool.query("INSERT INTO solution_exposures(owner_id,problem_id) VALUES($1,$2)", [a, greatest]);
  const s = await startSession(a, { problemId: greatest, mode: "try" });
  assert.equal(s.priorExposure.solutionSeen, true);
  const solved = await turn(s, a, "Store the first number, replace it when a larger one arrives, return it.");
  assert.ok((await learningRecord(a)).entries[0]!.notes.includes("The worked solution for this problem had already been opened."));
  const fresh = await startSession(a, { restartOf: solved.id, mode: "try" });
  assert.equal(fresh.attempt, 2);
  assert.equal(fresh.draft, "");
  const listed = ListProblemsResponse.parse([presentProblem({ data: { ...REVIEWED_PROBLEMS[0], checked: true }, flagged: false, solution_version: 1, shared: true, owner_id: null }, a, 0)]);
  assert.equal(/steps|finalAnswer|exampleExplanation|nums\[0\]/.test(JSON.stringify(listed)), false, "the problem list carries no solution content");
  console.info("PASS prior exposure is recorded, a new attempt keeps history, and the problem list response has no steps or answers");
}

async function main() {
  const before = { model: process.env.OPENROUTER_MODEL, key: process.env.OPENROUTER_API_KEY };
  process.env.OPENROUTER_MODEL = model;
  process.env.OPENROUTER_API_KEY = "fixture-placeholder-not-a-key";
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/models")) return Response.json({ data: [{ id: model, pricing: { prompt: "0", completion: "0" }, supported_parameters: ["response_format", "structured_outputs"] }] });
    if (url.endsWith("/key")) return Response.json({ data: { free_model_daily_requests: { remaining: 10 } } });
    assert.ok(url.endsWith("/chat/completions"), "no unexpected network destination");
    completions++;
    const output = await onCompletion(JSON.parse(init!.body as string));
    return output instanceof Response ? output : Response.json({ model, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }], usage: { cost: 0 } });
  };
  try {
    const greatest = await problem(REVIEWED_PROBLEMS[0]!);
    await modes(greatest);
    await reviewedJourney(greatest);
    await learnerFollowUps(greatest);
    await modelBoundaries(greatest);
    await unseenProblem();
    await exposure(greatest);
    console.info("Fixture replies only. NOT live inference, and not evidence about learners.");
  } finally {
    globalThis.fetch = nativeFetch;
    for (const [k, v] of [["OPENROUTER_MODEL", before.model], ["OPENROUTER_API_KEY", before.key]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await pool.query("DELETE FROM tutor_turns WHERE owner_id=ANY($1::text[])", [learners]);
    await pool.query("DELETE FROM tutor_sessions WHERE owner_id=ANY($1::text[])", [learners]);
    await pool.query("DELETE FROM solution_exposures WHERE owner_id=ANY($1::text[])", [learners]);
    await pool.query("DELETE FROM inference_requests WHERE author_id=ANY($1::text[])", [learners]);
    await pool.query("DELETE FROM submissions WHERE owner_id=ANY($1::text[])", [learners]);
    await pool.query("DELETE FROM problems WHERE id=ANY($1::text[]) OR owner_id=ANY($2::text[])", [problems, learners]);
    await pool.query("DELETE FROM learners WHERE id=ANY($1::text[])", [learners]);
    await pool.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
