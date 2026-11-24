import type { Cases, Finding, Step, Task } from "./types";
import { type Help, asksWhyItFailed, classify, checkAssignment, checkArithmetic, checkPrediction } from "./intent";
import { followUpFor } from "./bank";

export type Action = "check_move" | "explain_concept" | "reveal_step" | "compare_cases" | "test_method" | "verdict" | "clarify" | "foothold" | "unavailable";
export type Assessment = "supported" | "contradicted" | "uncertain" | "not_assessed";
export type Reply = {
  action: Action; text: string; scope: string | null; assessment: Assessment;
  // How the reply was produced, shown to the learner so a rule check is not mistaken for a model opinion.
  basis: "rule" | "reviewed" | "model" | "none";
  steps?: { index: number; show: string; code: string | null }[];
};
export type AttemptRecord = { revision: number; assistedBefore: boolean; helpBefore: string[]; afterFeedback: boolean; result: string; targetEvidence: string; target: string };
export type Observation = { target: string; evidence: string; afterCounterexample: boolean; help: string[]; uncertain: boolean };
export type TutorState = {
  pack: { taskId: string; params: { lower: number | null }; form: number } | null;
  reference: { status: "ready" | "pending" | "unavailable" | "needs_clarification"; note: string };
  reveals: { steps: number; why: number[]; full: boolean; concept: boolean; fadeAsked: number[] };
  pending: { cases: Cases; target: string } | null;
  clarified: boolean; askedReason: boolean; knowsFailure: boolean;
  // The learner's most recent method stated in a message, so a later reason or prediction is read with it.
  methodText: string;
  diagnosis: { target: string; hint: string } | null;
  // Kinds of help actually delivered, in order. A failed or stale request never appears here.
  help: string[];
  attempts: AttemptRecord[];
  observation: Observation | null;
  prior: { solutionSeen: boolean; earlierAttempts: number; earlierHelp: string[]; parentSteps: number };
  followUp: { status: "none" | "available" | "unavailable"; target: string | null; taskId: string | null; note: string; generated: unknown };
};
export type Decision = {
  state: TutorState; reply: Reply; help: string | null; solved: boolean; attempt: boolean;
  evidence: Record<string, unknown>;
  // Set when the rules could not interpret the request and a validated model reply may be used instead.
  needsModel?: "narrow" | "open";
};

export function initialState(): TutorState {
  return { pack: null, reference: { status: "pending", note: "" }, reveals: { steps: 0, why: [], full: false, concept: false, fadeAsked: [] },
    pending: null, clarified: false, askedReason: false, knowsFailure: false, methodText: "", diagnosis: null, help: [], attempts: [], observation: null,
    prior: { solutionSeen: false, earlierAttempts: 0, earlierHelp: [], parentSteps: 0 },
    followUp: { status: "none", target: null, taskId: null, note: "", generated: null } };
}

const OFFER_STEP = "If you would rather see a worked step, ask for one.";

export function revealSteps(state: TutorState, steps: Step[], amount: "next" | "all" | "why", role: "original" | "followup", index?: number) {
  const st = structuredClone(state);
  const reply = (text: string, shown: number[] = [], action: Action = "reveal_step"): Reply => ({ action, text, scope: null, assessment: "not_assessed", basis: "reviewed",
    steps: shown.map(i => ({ index: i + 1, show: steps[i]!.show, code: steps[i]!.code ?? null })) });
  if (!steps.length) return { state: st, help: null, reply: { ...reply("No worked steps are available for this problem yet.", [], "unavailable"), basis: "none" as const } };
  if (amount === "why") {
    const i = (index ?? 0) - 1;
    if (i < 0 || i >= st.reveals.steps) return { state: st, help: null, reply: reply("Reveal that step first, then you can ask why it works.", [], "clarify") };
    if (!steps[i]!.why) return { state: st, help: null, reply: { ...reply("No reviewed reason is stored for this step. Try explaining it in your own words first.", [], "unavailable"), basis: "none" as const } };
    if (!st.reveals.why.includes(i + 1)) st.reveals.why.push(i + 1);
    return { state: st, help: "step_reason", reply: reply(`Why step ${i + 1} works: ${steps[i]!.why}`) };
  }
  if (amount === "all") {
    const from = st.reveals.steps;
    st.reveals.steps = steps.length; st.reveals.full = true;
    return { state: st, help: "full_solution", reply: reply(from ? "Here are the remaining steps." : "Here are all the steps.", steps.map((_, i) => i).slice(from)) };
  }
  const next = st.reveals.steps;
  if (next >= steps.length) return { state: st, help: null, reply: reply("All the steps are already shown.", [], "clarify") };
  // Fading: a step whose counterpart was shown on the earlier problem is first offered back to the learner.
  if (role === "followup" && next < st.prior.parentSteps && !st.reveals.fadeAsked.includes(next)) {
    st.reveals.fadeAsked.push(next);
    return { state: st, help: null, reply: reply("On the earlier problem you were shown the step that plays this role. Try supplying this one yourself first: what would it be here? If you ask again, I will show it.", [], "clarify") };
  }
  st.reveals.steps = next + 1;
  if (st.reveals.steps === steps.length) st.reveals.full = true;
  const last = st.reveals.steps === steps.length;
  return { state: st, help: last ? "full_solution" : "step", reply: reply(
    `Here is step ${next + 1} of ${steps.length}. ${last ? "That completes the solution. Can you say why each step is needed?" : "Why does this step work? You can explain it in your own words, ask me why, or try the next step yourself."}`, [next]) };
}

export function recordAttempt(st: TutorState, revision: number, finding: Pick<Finding, "target" | "targetEvidence">, result: string) {
  const helpBefore = st.help.filter(h => h !== "feedback");
  st.attempts.push({ revision, assistedBefore: helpBefore.length > 0, helpBefore: [...new Set(helpBefore)], afterFeedback: st.attempts.length > 0,
    result, targetEvidence: finding.targetEvidence, target: finding.target });
}

export function decide(input: { task: Task; problemText: string; state: TutorState; draft: string; message: string; help: Help | null; role: "original" | "followup"; revision: number }): Decision | { reveal: "next" | "all" } {
  const { task, problemText, draft, message, help, revision } = input;
  const st = structuredClone(input.state);
  const req = classify(message, draft, help);
  const make = (reply: Omit<Reply, "scope" | "basis"> & Partial<Pick<Reply, "scope" | "basis">>, extra: Partial<Decision> = {}): Decision => {
    if (reply.action !== "clarify") st.clarified = false;
    if (extra.help) st.help.push(extra.help);
    return { state: st, reply: { scope: null, basis: "rule", ...reply }, help: null, solved: false, attempt: false, evidence: { request: req.kind }, ...extra };
  };
  const foothold = () => make({ action: "foothold", text: st.diagnosis?.hint ?? task.foothold, assessment: "not_assessed", basis: "reviewed" }, { help: "hint" });

  if (req.kind === "syntax_check") {
    const fact = req.code ? checkAssignment(req.code) : "unknown";
    if (fact === "unknown") return make({ action: "check_move", scope: "Python syntax only", assessment: "uncertain",
      text: "I can only confirm single simple assignments by rule, and I do not run code, so I can't confirm that one. This is not a yes or a no." }, { needsModel: "narrow" });
    return make({ action: "check_move", scope: "Python syntax only", assessment: "not_assessed",
      text: fact === "valid" ? "Yes. That assignment is valid Python." : "No. That name is a reserved word in Python, so it can't be used as a variable name." }, { help: "scoped_check" });
  }
  if (req.kind === "arithmetic_check") {
    const fact = checkArithmetic(req.left, req.right);
    if (!fact) return make({ action: "check_move", scope: "This calculation only", assessment: "uncertain", text: "I couldn't evaluate that calculation by rule, so I can't confirm it. This is not a yes or a no." }, { needsModel: "narrow" });
    return make({ action: "check_move", scope: "This calculation only", assessment: "not_assessed",
      text: fact.equal ? `Yes. ${req.left} is ${fact.left}.` : `No. ${req.left} is ${fact.left}, not ${fact.right}.` }, { help: "scoped_check" });
  }
  if (req.kind === "reveal") return { reveal: req.amount };
  if (req.kind === "hold") return make({ action: "clarify", text: "I'll leave the worked steps hidden. Is there something specific you'd like me to check?", assessment: "not_assessed" });
  if (req.kind === "list_input") {
    const signature = /^\s*def\s+(\w+)\s*\(\s*([A-Za-z_]\w*)\s*\)/m.exec(draft);
    if (task.subject === "programming" && signature &&
      new RegExp(`\\b${signature[1]}\\s*\\(\\s*${signature[2]}\\s*\\)`).test(problemText) &&
      /\b(?:(?:nonempty|empty) list|list of|takes a list|given a list)\b/i.test(problemText)) {
      return make({ action: "check_move", scope: "Function input only", assessment: "not_assessed",
        text: `Yes. ${signature[2]} is the one parameter, and it receives a list.` }, { help: "scoped_check" });
    }
    return make({ action: "check_move", scope: "Function input only", assessment: "uncertain",
      text: "I couldn't confirm the function's input from the problem and your draft." }, { needsModel: "narrow" });
  }
  if (!help && !req.scoped && st.pending && (req.kind === "concept" || req.kind === "attempt" || req.kind === "stuck") && asksWhyItFailed(message)) {
    const { cases, target } = st.pending;
    const current = task.evaluate(draft.trim() ? draft : st.methodText, "");
    if (current.target === target && current.cases?.fail === cases.fail && current.cases.got === cases.got) {
      return make({ action: "test_method", assessment: "not_assessed",
        text: `Go back to ${cases.fail}. Your rule is to ${current.reflect}. What happens at the first item, and what is stored after the next one?` },
      { help: "trace" });
    }
    st.pending = null;
  }
  if (req.kind === "concept") {
    const text = task.topics.find(t => t.match.test(message))?.text ?? task.concept;
    if (!text) return make({ action: "unavailable", assessment: "not_assessed", basis: "none",
      text: `No reviewed explanation is stored for this problem, and the tutor model is needed to write one. ${OFFER_STEP}` }, { needsModel: "open" });
    st.reveals.concept = true;
    return make({ action: "explain_concept", assessment: "not_assessed", basis: "reviewed", text }, { help: "concept" });
  }
  if (req.kind === "hint") return foothold();
  if (req.scoped) return make({ action: "check_move", scope: "Only what you asked", assessment: "uncertain",
    text: "I can't check that specific point by rule. I have not looked at anything else in your attempt." }, { needsModel: "narrow" });

  if (st.pending && !(req.kind === "attempt" && task.evaluate("", message).verdict === "supported")) {
    const { cases, target } = st.pending;
    const outcome = checkPrediction(message, cases);
    st.pending = null; st.knowsFailure = true;
    return make({ action: "test_method", assessment: "contradicted",
      text: outcome === "correct"
        ? `Right: for ${cases.fail} your version gives ${cases.got}, and the correct result there is ${cases.expected}. What would you change so it handles that case too? The fix is yours to find; ask if you want a hint.`
        : `Let's trace it. ${cases.trace} What would you change so it handles that case too? The fix is yours to find; ask if you want a hint.` },
    { help: outcome === "correct" ? null : "trace", evidence: { request: "prediction", prediction: outcome, target } });
  }
  if (req.kind === "stuck" && (!draft.trim() || st.clarified)) return foothold();

  let finding = task.evaluate(draft, message);
  if (finding.verdict === "uncertain" && st.methodText) {
    const remembered = task.evaluate(`${draft}\n${st.methodText}`, message);
    if (remembered.verdict !== "uncertain") finding = remembered;
  } else if (finding.verdict !== "uncertain" && message.trim() && task.evaluate("", message).verdict !== "uncertain") st.methodText = message;
  const outcome = finding.verdict === "uncertain" ? task.checkOutcome?.(message) ?? null : null;
  const evidence = { request: req.kind, verdict: finding.verdict, target: finding.target, targetEvidence: finding.targetEvidence, quote: finding.quote, method: finding.reflect };
  if (outcome) {
    recordAttempt(st, revision, { target: finding.target, targetEvidence: "unassessed" }, outcome.right ? "outcome_right" : "outcome_wrong");
    if (!outcome.right) st.knowsFailure = true;
    return make({ action: "verdict", scope: "This one output only", assessment: outcome.right ? "not_assessed" : "contradicted",
      text: outcome.right
        ? `Yes: for ${outcome.input} the right result is ${outcome.expected}. One correct output can't confirm the method in general. Can you describe your method, or trace it on that input?`
        : `For ${outcome.input} the right result is ${outcome.expected}, so ${outcome.claimed} is not it. I can't tell from the output alone what in your method causes that. Can you describe your method or paste it?` },
    { help: "feedback", attempt: true, evidence: { ...evidence, outcome } });
  }
  if (finding.verdict === "uncertain") {
    const substantial = `${draft}\n${message}`.trim().length >= 25 && !(req.kind === "attempt" && req.bare);
    if (req.kind === "stuck") return foothold();
    if (substantial) return make({ action: "verdict", assessment: "uncertain",
      text: `I couldn't follow that well enough to check it by rule, so I am not marking it right or wrong. You can describe it step by step in plain words, or ask for a hint. ${OFFER_STEP}` }, { needsModel: "open", evidence });
    if (st.clarified) return foothold();
    st.clarified = true;
    return make({ action: "clarify", assessment: "not_assessed", text: req.kind === "attempt" && req.bare
      ? `What does that value refer to: the result of your method on a particular input? Tell me the input, or describe your method, and I can check it. ${OFFER_STEP}`
      : `I'm not sure what you would like. I can check one line or calculation, explain an idea, look at your attempt, or show a worked step. Which would help?` }, { needsModel: "open", evidence });
  }

  if (finding.verdict === "insufficient") {
    recordAttempt(st, revision, finding, "insufficient");
    st.askedReason = true;
    return make({ action: "verdict", assessment: "not_assessed", text: `${finding.detail} ${finding.askReason ?? ""}`.trim() }, { help: "feedback", attempt: true, evidence });
  }
  if (finding.verdict === "violates") {
    recordAttempt(st, revision, finding, "violates");
    return make({ action: "verdict", assessment: "contradicted", text: `${finding.detail} Can you find a way that stays inside that rule?` }, { help: "feedback", attempt: true, evidence });
  }
  if (finding.verdict === "contradicted") {
    recordAttempt(st, revision, finding, "contradicted");
    const cases = finding.cases!;
    st.diagnosis = { target: finding.target, hint: finding.hint ?? task.foothold };
    if (finding.ask) {
      st.pending = { cases, target: finding.target };
      return make({ action: "test_method", assessment: "contradicted", text: `${finding.detail} ${finding.ask}` }, { help: "trace", attempt: true, evidence });
    }
    if (st.knowsFailure) return make({ action: "verdict", assessment: "contradicted",
      text: `With that rule (${finding.reflect}), on ${cases.fail}: ${cases.trace} What would you change? The fix is yours to find; ask if you want a hint.` }, { help: "feedback", attempt: true, evidence });
    st.pending = { cases, target: finding.target };
    if (req.kind === "attempt" && (req.claimsGeneral || help === "check")) return make({ action: "compare_cases", assessment: "contradicted",
      text: `${help === "check" ? `Not yet. ${finding.detail} ` : ""}Let's test it on ${cases.pass ? `two inputs: ${cases.pass} and ${cases.fail}` : `this input: ${cases.fail}`}. Using your rule exactly as you described it (${finding.reflect}), what does it give for ${cases.pass ? "each" : "it"}?` },
    { help: "counterexample", attempt: true, evidence });
    return make({ action: "test_method", assessment: "contradicted",
      text: `So your method is: ${finding.reflect}. Trace it on ${cases.fail}: what is stored after each step, and what comes out at the end?` }, { help: "trace", attempt: true, evidence });
  }

  // Supported.
  if (finding.askReason && !st.askedReason) {
    recordAttempt(st, revision, finding, "supported_outcome");
    st.askedReason = true;
    return make({ action: "verdict", scope: "Outcome only so far", assessment: "supported", text: `${finding.detail} ${finding.askReason}` }, { help: "feedback", attempt: true, evidence });
  }
  recordAttempt(st, revision, finding, "supported");
  const target = st.diagnosis?.target ?? finding.target;
  const afterCounterexample = !!st.diagnosis && st.diagnosis.target === finding.target;
  st.observation = { target: finding.target, evidence: finding.targetEvidence, afterCounterexample, help: [...new Set(st.help.filter(h => h !== "feedback"))], uncertain: false };
  const taskId = followUpFor(target);
  st.followUp = taskId && taskId !== task.id
    ? { status: "available", target, taskId, note: "", generated: null }
    : { status: "unavailable", target, taskId: null, note: "A checked follow-up is not available for this problem.", generated: null };
  st.pending = null;
  return make({ action: "verdict", assessment: "supported", text: finding.detail }, { help: "feedback", attempt: true, solved: true, evidence });
}
