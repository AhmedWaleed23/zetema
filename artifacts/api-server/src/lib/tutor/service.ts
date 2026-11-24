import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { AppError, aiAvailable, requestStructured, reviewModel } from "../openrouter";
import { reserveInference, finishInference, failInference } from "../inference-budget";
import { visibleProblem } from "../explanation-store";
import { generate } from "../problem-service";
import { failureNotice } from "../failure-category";
import { getTask, matchTask, TARGET_STATEMENTS } from "./bank";
import { type Reply, type TutorState, decide, initialState, revealSteps, recordAttempt } from "./engine";
import type { Help } from "./intent";
import {
  TUTOR_PROMPT, VARIANT_PROMPT, VERIFY_PROMPT, tutorTurnJsonSchema, variantJsonSchema, verifyJsonSchema, variantSchema,
  genericTask, validateTutorOutput, variantDefects, verifierAgrees, type Variant,
} from "./model";
import type { Task } from "./types";

export type Mode = "try" | "concept" | "steps";
type Row = {
  id: string; owner_id: string; problem_id: string | null; submission_id: string | null; parent_id: string | null;
  kind: "original" | "followup"; variant_id: string | null; attempt: number; mode: Mode; stage: "working" | "solved";
  problem_text: string; draft: string; revision: number; state: TutorState; created_at: Date; updated_at: Date;
};
type Db = { query: (text: string, values?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> };
const PENDING_MS = 90_000;

async function ownSession(db: Db, owner: string, id: string, lock = false): Promise<Row> {
  const { rows } = await db.query(`SELECT * FROM tutor_sessions WHERE id=$1 AND owner_id=$2${lock ? " FOR UPDATE" : ""}`, [id, owner]);
  if (!rows[0]) throw new AppError(404, "Practice session not found.");
  return rows[0];
}
async function transaction<T>(work: (client: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
async function problemData(db: Db, row: Row) {
  if (!row.problem_id) return null;
  return (await db.query("SELECT data FROM problems WHERE id=$1", [row.problem_id])).rows[0]?.data ?? null;
}
function variantOf(row: Row): Variant | null {
  const parsed = variantSchema.safeParse(row.state.followUp.generated);
  return row.kind === "followup" && parsed.success ? parsed.data : null;
}
async function taskFor(db: Db, row: Row): Promise<{ task: Task; data: any }> {
  const data = await problemData(db, row);
  if (row.state.pack) return { task: getTask(row.state.pack.taskId, row.state.pack.params)!, data };
  const variant = variantOf(row);
  if (variant) return { task: { ...genericTask({ steps: [{ expression_or_code: variant.solution, action: "Reference solution" }], finalAnswer: "" }), label: variant.title, role: "followup" }, data: null };
  return { task: genericTask(data ?? {}), data };
}
const stepsOf = (row: Row, task: Task) => task.steps(row.state.pack?.form ?? 0);

function present(row: Row, task: Task, turns: any[], child: { id: string } | null) {
  const st = row.state, steps = stepsOf(row, task);
  const showSteps = row.mode === "steps" || st.reveals.steps > 0;
  const next = steps[st.reveals.steps];
  return {
    id: row.id, kind: row.kind, mode: row.mode, stage: row.stage, attempt: row.attempt, parentSessionId: row.parent_id,
    problem: { label: task.label, subject: task.subject, text: row.problem_text },
    draft: row.draft, revision: row.revision,
    reference: { status: st.reference.status, note: st.reference.note, reviewed: !!st.pack },
    steps: {
      available: steps.length > 0, total: showSteps ? steps.length : null, full: st.reveals.full,
      nextIsLast: showSteps && st.reveals.steps === steps.length - 1, nextContainsAnswer: showSteps && !!next?.containsAnswer,
      revealed: steps.slice(0, st.reveals.steps).map((s, i) => ({ index: i + 1, show: s.show, code: s.code ?? null,
        why: st.reveals.why.includes(i + 1) ? s.why : null, hasWhy: !!s.why })),
    },
    turns: turns.map(t => ({ id: t.id, kind: t.kind, status: t.status, revision: t.revision, message: t.request.message ?? "", help: t.request.help ?? null,
      reply: t.status === "delivered" ? t.reply : null, notice: t.reply?.notice ?? null, createdAt: new Date(t.created_at).toISOString() })),
    priorExposure: { solutionSeen: st.prior.solutionSeen, earlierAttempts: st.prior.earlierAttempts },
    followUp: { status: child ? "started" : st.followUp.status, sessionId: child?.id ?? null, note: st.followUp.note },
    // The solution-bearing legacy page is linked only after an explicit full reveal.
    solutionProblemId: st.reveals.full && row.kind === "original" ? row.problem_id : null,
    firstAttemptRecorded: st.attempts.length > 0, practiceAfterFeedback: st.attempts.length > 0 && row.stage !== "solved",
    aiAvailable: aiAvailable(),
  };
}
async function view(db: Db, owner: string, id: string) {
  const row = await ownSession(db, owner, id);
  const { task } = await taskFor(db, row);
  const { rows: turns } = await db.query("SELECT * FROM tutor_turns WHERE session_id=$1 ORDER BY seq", [id]);
  const { rows: children } = await db.query("SELECT id FROM tutor_sessions WHERE parent_id=$1 AND owner_id=$2 ORDER BY attempt DESC LIMIT 1", [id, owner]);
  return present(row, task, turns, children[0] ?? null);
}
export const getSession = (owner: string, id: string) => view(pool, owner, id);

async function insertTurn(db: Db, row: Row, turn: { id: string; kind: string; status: string; revision: number; request: unknown; reply: unknown; evidence: unknown }) {
  await db.query(`INSERT INTO tutor_turns(id,session_id,owner_id,seq,revision,kind,status,request,reply,evidence,completed_at)
    VALUES($1,$2,$3,(SELECT COALESCE(max(seq),0)+1 FROM tutor_turns WHERE session_id=$2),$4,$5,$6,$7,$8,$9,CASE WHEN $6='pending' THEN NULL ELSE now() END)`,
    [turn.id, row.id, row.owner_id, turn.revision, turn.kind, turn.status, JSON.stringify(turn.request), turn.reply && JSON.stringify(turn.reply), turn.evidence && JSON.stringify(turn.evidence)]);
}
async function saveState(db: Db, row: Row, patch: { state?: TutorState; draft?: string; revision?: number; stage?: string; mode?: Mode; problemId?: string }) {
  await db.query(`UPDATE tutor_sessions SET state=$2,draft=$3,revision=$4,stage=$5,mode=$6,problem_id=$7,updated_at=now() WHERE id=$1`,
    [row.id, JSON.stringify(patch.state ?? row.state), patch.draft ?? row.draft, patch.revision ?? row.revision, patch.stage ?? row.stage, patch.mode ?? row.mode, patch.problemId ?? row.problem_id]);
}

// Choosing "Teach me the concept" shows the reviewed principle once and records it as help.
async function applyMode(db: Db, row: Row, mode: Mode) {
  const { task } = await taskFor(db, row);
  const state = structuredClone(row.state);
  if (mode === "concept" && !state.reveals.concept) {
    const reply: Reply = task.concept
      ? { action: "explain_concept", text: task.concept, scope: null, assessment: "not_assessed", basis: "reviewed" }
      : { action: "unavailable", text: "No reviewed concept explanation is stored for this problem. Ask a question in your own words, or switch to worked steps.", scope: null, assessment: "not_assessed", basis: "none" };
    if (task.concept) { state.reveals.concept = true; state.help.push("concept"); }
    if (task.concept || !row.state.reveals.concept) await insertTurn(db, row, { id: `mode-${randomUUID()}`, kind: "mode", status: "delivered", revision: row.revision, request: { help: "concept" }, reply, evidence: null });
  }
  await saveState(db, row, { state, mode });
}

export async function startSession(owner: string, input: { problemId?: string; submissionId?: string; restartOf?: string; mode: Mode }) {
  const id = await transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`tutor-start:${owner}`]);
    let base: Pick<Row, "problem_id" | "submission_id" | "parent_id" | "kind" | "variant_id" | "problem_text"> & { generated?: unknown };
    let uncertain: string | null = null, checked = false;
    if (input.restartOf) {
      const prior = await ownSession(client, owner, input.restartOf);
      base = { ...prior, generated: prior.state.followUp.generated };
    } else if (input.problemId) {
      const p = await visibleProblem(input.problemId, owner);
      base = { problem_id: p.id, submission_id: null, parent_id: null, kind: "original", variant_id: null, problem_text: p.data.text };
    } else if (input.submissionId) {
      const { rows } = await client.query("SELECT * FROM submissions WHERE id=$1 AND owner_id=$2", [input.submissionId, owner]);
      if (!rows[0]) throw new AppError(404, "Confirmed problem not found.");
      base = { problem_id: rows[0].problem_id, submission_id: rows[0].id, parent_id: null, kind: "original", variant_id: null, problem_text: rows[0].text };
    } else throw new AppError(400, "Choose a problem to practise.");

    const same = base.kind === "followup" ? ["variant_id", base.variant_id] : base.submission_id ? ["submission_id", base.submission_id] : ["problem_id", base.problem_id];
    const earlier: Row[] = (await client.query(`SELECT * FROM tutor_sessions WHERE owner_id=$1 AND kind=$2 AND ${same[0]}=$3 ORDER BY attempt DESC`, [owner, base.kind, same[1]])).rows;
    if (earlier[0] && !input.restartOf) return earlier[0].id as string;

    const state = initialState();
    const data = base.problem_id ? (await client.query("SELECT data FROM problems WHERE id=$1", [base.problem_id])).rows[0]?.data : null;
    if (data?.uncertainty) uncertain = data.uncertaintyReason || "The problem as confirmed leaves out information needed to solve it.";
    checked = !!data?.checked;
    const match = base.kind === "original" ? matchTask(base.problem_text) : null;
    const newId = randomUUID();
    if (base.kind === "followup") {
      const parent = base.parent_id ? await ownSession(client, owner, base.parent_id) : null;
      state.prior.parentSteps = parent?.state.reveals.steps ?? 0;
      if (getTask(base.variant_id ?? "")) state.pack = { taskId: base.variant_id!, params: { lower: null }, form: 0 };
      state.followUp.generated = base.generated ?? null;
      state.reference = { status: "ready", note: state.pack ? "Reviewed practice problem." : "Model-proposed practice problem; its answer was re-solved independently, not reviewed by a person." };
    } else if (match) {
      // Form 0 matches the saved worked solution a full reveal links to. The checks do not depend on the form.
      state.pack = { ...match, form: 0 };
      state.reference = { status: "ready", note: "Reviewed problem: checks on this page use hand-verified rules." };
    } else if (uncertain) state.reference = { status: "needs_clarification", note: uncertain };
    else if (data) state.reference = { status: "ready", note: checked ? "Worked steps come from a manually checked solution." : "Worked steps come from an AI-generated draft solution and can contain mistakes." };
    else state.reference = { status: "pending", note: "No reference has been prepared for this problem yet. You can start working straight away." };

    const seen = base.problem_id ? (await client.query(`SELECT 1 FROM solution_exposures WHERE owner_id=$1 AND problem_id=$2
      UNION ALL SELECT 1 FROM explanations WHERE author_id=$1 AND problem_id=$2`, [owner, base.problem_id])).rowCount! > 0 : false;
    state.prior = { ...state.prior, solutionSeen: seen || earlier.some(e => e.state.reveals.full), earlierAttempts: earlier.length,
      earlierHelp: [...new Set(earlier.flatMap(e => [...e.state.help, ...e.state.prior.earlierHelp]).filter(h => h !== "feedback"))] };
    await client.query(`INSERT INTO tutor_sessions(id,owner_id,problem_id,submission_id,parent_id,kind,pack_id,variant_id,attempt,mode,problem_text,state)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [newId, owner, base.problem_id, base.submission_id, base.parent_id, base.kind, state.pack?.taskId ?? null, base.variant_id, earlier.length + 1, "try", base.problem_text, JSON.stringify(state)]);
    await applyMode(client, await ownSession(client, owner, newId), input.mode);
    return newId;
  });
  return view(pool, owner, id);
}

export async function setMode(owner: string, id: string, mode: Mode) {
  await transaction(async client => applyMode(client, await ownSession(client, owner, id, true), mode));
  return view(pool, owner, id);
}

export async function saveDraft(owner: string, id: string, draft: string, expectedRevision: number) {
  await transaction(async client => {
    const row = await ownSession(client, owner, id, true);
    if (row.revision !== expectedRevision) throw new AppError(409, "Your attempt changed in another tab. Reload to continue from the latest saved version.");
    if (row.draft !== draft) await saveState(client, row, { draft, revision: row.revision + 1 });
  });
  return view(pool, owner, id);
}

// Prepares a private reference for an unseen class problem by reusing the existing solution generator.
export async function prepareReference(owner: string, id: string) {
  const row = await ownSession(pool, owner, id);
  if (!row.submission_id || row.state.pack || !["pending", "unavailable"].includes(row.state.reference.status)) return view(pool, owner, id);
  let reference: TutorState["reference"], problemId: string | undefined;
  try {
    const problem = await generate(row.submission_id, owner);
    problemId = problem.id;
    reference = problem.uncertainty
      ? { status: "needs_clarification", note: problem.uncertaintyReason || "The problem as confirmed leaves out information needed to solve it." }
      : { status: "ready", note: "Worked steps come from an AI-generated draft solution and can contain mistakes." };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    reference = { status: "unavailable", note: `A reference could not be prepared. ${failureNotice(error.classification, error.diagnostics.retryAfter)} You can keep working; attempts will not be assessed without a reference.` };
  }
  await transaction(async client => {
    const current = await ownSession(client, owner, id, true);
    await saveState(client, current, { state: { ...current.state, reference }, problemId });
  });
  return view(pool, owner, id);
}

type TurnInput = { turnId: string; revision: number; draft: string; message: string; help: Help | null };
const HELP_FOR_ACTION: Record<string, string | null> = { check_move: "scoped_check", explain_concept: "concept", compare_cases: "counterexample", test_method: "trace", verdict: "feedback", clarify: null };

function finish(row: Row, state: TutorState, solved: boolean) {
  if (solved && row.kind === "followup") state.followUp = { ...state.followUp, status: "none", target: null, taskId: null, note: "" };
  return { state, stage: solved ? "solved" : row.stage };
}

export async function submitTurn(owner: string, id: string, input: TurnInput) {
  const waiting = await transaction(async client => {
    const row = await ownSession(client, owner, id, true);
    if ((await client.query("SELECT 1 FROM tutor_turns WHERE session_id=$1 AND id=$2", [id, input.turnId])).rowCount) return null;
    const inflight: { created_at: Date }[] = (await client.query("SELECT id,created_at FROM tutor_turns WHERE session_id=$1 AND status='pending'", [id])).rows;
    if (inflight.some(t => Date.now() - new Date(t.created_at).getTime() < PENDING_MS)) throw new AppError(409, "A reply is still being prepared. Your work is saved.");
    if (inflight.length) await client.query("UPDATE tutor_turns SET status='unavailable',completed_at=now() WHERE session_id=$1 AND status='pending'", [id]);
    if (input.revision !== row.revision) throw new AppError(409, "Your attempt changed in another tab. Reload to continue from the latest saved version.");
    const revision = input.draft === row.draft ? row.revision : row.revision + 1;
    const { task, data } = await taskFor(client, row);
    const request = { message: input.message, help: input.help };
    const decision = decide({ task, problemText: row.problem_text, state: row.state, draft: input.draft, message: input.message, help: input.help, role: row.kind, revision });
    if ("reveal" in decision) {
      const shown = revealSteps(row.state, stepsOf(row, task), decision.reveal, row.kind);
      if (shown.help) shown.state.help.push(shown.help);
      await insertTurn(client, row, { id: input.turnId, kind: "reveal", status: "delivered", revision, request, reply: shown.reply, evidence: { help: shown.help } });
      await saveState(client, row, { state: shown.state, draft: input.draft, revision });
      return null;
    }
    if (decision.needsModel && aiAvailable()) {
      await insertTurn(client, row, { id: input.turnId, kind: "ask", status: "pending", revision, request, reply: null, evidence: null });
      await saveState(client, row, { draft: input.draft, revision });
      return { decision, revision, task, data, row };
    }
    const reply = decision.needsModel ? { ...decision.reply, notice: "The tutor model is not configured, so this reply used rules only." } : decision.reply;
    await insertTurn(client, row, { id: input.turnId, kind: decision.attempt ? "attempt" : "ask", status: "delivered", revision, request, reply, evidence: { ...decision.evidence, help: decision.help } });
    await saveState(client, row, { ...finish(row, decision.state, decision.solved), draft: input.draft, revision });
    return null;
  });
  if (!waiting) return view(pool, owner, id);

  // The provider is called outside any transaction; its reply is applied only if the attempt has not moved on.
  const { decision, revision, task, data, row } = waiting;
  const steps = stepsOf(row, task);
  // Reviewed problems have more than one reference form; none of them may leak.
  const hidden = row.state.pack ? [...steps, ...task.steps((row.state.pack.form + 1) % 2).filter(s => !steps.some(t => t.code === s.code))] : steps;
  const context = {
    problem: row.problem_text, draft: input.draft, message: input.message, narrow: decision.needsModel === "narrow",
    reference: steps.length ? { steps: hidden.map(s => ({ expression_or_code: s.code ?? s.show, action: s.show })), finalAnswer: data?.finalAnswer ?? "", assumptions: data?.assumptions ?? [] } : null,
    referenceUncertain: row.state.reference.status !== "ready", revealedSteps: row.state.reveals.steps, solutionShown: row.state.reveals.full,
  };
  let validated: ReturnType<typeof validateTutorOutput> | null = null, notice: string | null = null, requestId: string | undefined;
  let retryable = false;
  try {
    requestId = await reserveInference(owner, "tutor_turn");
    const result = await requestStructured(TUTOR_PROMPT, {
      problem: context.problem, private_reference: context.reference, learner_attempt: input.draft, learner_message: input.message,
      requested_help: input.help, narrow_request: context.narrow, steps_already_shown: context.revealedSteps, solution_shown: context.solutionShown,
      reference_is_dependable: !context.referenceUncertain,
    }, reviewModel(), undefined, tutorTurnJsonSchema);
    validated = validateTutorOutput(result.output, context);
    if (validated.ok) await finishInference(requestId, result);
    else {
      // Only the names of the failed checks are kept; learner text and the rejected reply are not.
      await failInference(requestId, new AppError(503, "Tutor reply rejected by validation.", "invalid_output", { validationCause: validated.reasons.join(","), model: result.model, usage: result.usage }));
      notice = failureNotice("invalid_output");
    }
  } catch (error) {
    if (requestId) await failInference(requestId, error);
    const e = error instanceof AppError ? error : new AppError(503, "Tutor model unavailable.", "unknown");
    retryable = ["timeout", "transport", "provider_failure"].includes(e.classification);
    notice = failureNotice(e.classification, e.diagnostics.retryAfter);
  }
  await transaction(async client => {
    const current = await ownSession(client, owner, id, true);
    const { rows } = await client.query("SELECT status FROM tutor_turns WHERE session_id=$1 AND id=$2 FOR UPDATE", [id, input.turnId]);
    if (rows[0]?.status !== "pending") return;
    if (current.revision !== revision) {
      await client.query("UPDATE tutor_turns SET status='stale',completed_at=now() WHERE session_id=$1 AND id=$2", [id, input.turnId]);
      return;
    }
    if (retryable) {
      await client.query("UPDATE tutor_turns SET status='unavailable',completed_at=now(),reply=$1 WHERE session_id=$2 AND id=$3",
        [JSON.stringify({ notice: "The tutor couldn’t finish answering. Your work is saved." }), id, input.turnId]);
      return;
    }
    let state = structuredClone(current.state), reply: Reply & { notice?: string }, solved = false, kind = "ask";
    let evidence: Record<string, unknown> = { ...decision.evidence, basis: "rule_fallback" };
    if (validated?.ok && !(validated.reply.action === "clarify" && state.clarified)) {
      reply = validated.reply; evidence = validated.evidence; solved = validated.solved;
      state.clarified = reply.action === "clarify";
      const judged = ["verdict", "compare_cases", "test_method"].includes(reply.action) && (reply.assessment === "supported" || reply.assessment === "contradicted");
      if (judged) {
        kind = "attempt";
        recordAttempt(state, revision, { target: String(evidence.target ?? ""), targetEvidence: evidence.targetEvidence === "demonstrated" ? "demonstrated" : "unassessed" }, solved ? "supported" : reply.assessment === "supported" ? "supported_outcome" : "contradicted");
      }
      const help = HELP_FOR_ACTION[reply.action] ?? null;
      if (help) state.help.push(help);
      if (solved) {
        state.observation = { target: String(evidence.target ?? ""), evidence: evidence.targetEvidence === "demonstrated" ? "demonstrated" : "unassessed",
          afterCounterexample: state.help.includes("counterexample"), help: [...new Set(state.help.filter(h => h !== "feedback"))], uncertain: true };
        state.followUp = { status: "available", target: String(evidence.target ?? ""), taskId: null, note: "", generated: null };
      }
    } else {
      // Nothing from the provider may be shown: fall back to the rule reply, which never contains a verdict.
      state = decision.state; reply = { ...decision.reply, notice: notice ?? failureNotice("invalid_output") };
    }
    await client.query("UPDATE tutor_turns SET status='delivered',kind=$3,reply=$4,evidence=$5,completed_at=now() WHERE session_id=$1 AND id=$2",
      [id, input.turnId, kind, JSON.stringify(reply), JSON.stringify(evidence)]);
    await saveState(client, current, finish(current, state, solved));
  });
  return view(pool, owner, id);
}

export async function reveal(owner: string, id: string, input: { turnId: string; amount: "next" | "all" | "why"; index?: number }) {
  await transaction(async client => {
    const row = await ownSession(client, owner, id, true);
    if ((await client.query("SELECT 1 FROM tutor_turns WHERE session_id=$1 AND id=$2", [id, input.turnId])).rowCount) return;
    const { task } = await taskFor(client, row);
    const shown = revealSteps(row.state, stepsOf(row, task), input.amount, row.kind, input.index);
    if (shown.help) shown.state.help.push(shown.help);
    await insertTurn(client, row, { id: input.turnId, kind: "reveal", status: "delivered", revision: row.revision,
      request: { help: input.amount === "all" ? "all_steps" : input.amount === "why" ? "why" : "step", index: input.index ?? null }, reply: shown.reply, evidence: { help: shown.help } });
    await saveState(client, row, { state: shown.state });
  });
  return view(pool, owner, id);
}

async function proposeVariant(owner: string, parent: Row, task: Task): Promise<{ variant: Variant } | { note: string }> {
  const steps = stepsOf(parent, task);
  const unavailable = (why: string) => ({ note: `A checked follow-up is not available for this problem. ${why}` });
  let requestId: string | undefined;
  try {
    requestId = await reserveInference(owner, "tutor_variant");
    const proposal = await requestStructured(VARIANT_PROMPT, { original_problem: parent.problem_text, reasoning_target: parent.state.followUp.target ?? "",
      original_solution_outline: steps.map(s => s.show) }, reviewModel(), undefined, variantJsonSchema);
    const defects = variantDefects(proposal.output, parent.problem_text, parent.state.followUp.target ?? "");
    if (defects.length) {
      await failInference(requestId, new AppError(503, "Follow-up proposal rejected.", "invalid_output", { validationCause: defects.join(","), model: proposal.model, usage: proposal.usage }));
      return unavailable("The proposed problem did not pass its checks, so it was not shown.");
    }
    await finishInference(requestId, proposal);
    const variant = variantSchema.parse(proposal.output);
    requestId = await reserveInference(owner, "tutor_variant_check");
    const check = await requestStructured(VERIFY_PROMPT, { problem: variant.prompt, inputs: [variant.check_input, variant.shortcut_input] }, reviewModel(), undefined, verifyJsonSchema);
    if (!verifierAgrees(variant, check.output)) {
      await failInference(requestId, new AppError(503, "Follow-up answer check disagreed.", "invalid_output", { validationCause: "inconsistent_answer", model: check.model, usage: check.usage }));
      return unavailable("Its answer could not be confirmed independently, so it was not shown.");
    }
    await finishInference(requestId, check);
    return { variant };
  } catch (error) {
    if (requestId) await failInference(requestId, error);
    const e = error instanceof AppError ? error : new AppError(503, "Follow-up unavailable.", "unknown");
    return unavailable(failureNotice(e.classification, e.diagnostics.retryAfter));
  }
}

export async function startFollowUp(owner: string, parentId: string) {
  const parent = await ownSession(pool, owner, parentId);
  if (parent.kind !== "original" || parent.stage !== "solved") throw new AppError(409, "Finish the original problem before starting a follow-up.");
  const { rows: existing } = await pool.query("SELECT id FROM tutor_sessions WHERE parent_id=$1 AND owner_id=$2 ORDER BY attempt DESC LIMIT 1", [parentId, owner]);
  if (existing[0]) return view(pool, owner, existing[0].id);
  const follow = parent.state.followUp;
  if (follow.status !== "available") return view(pool, owner, parentId);
  const reviewed = follow.taskId ? getTask(follow.taskId) : null;
  let generated: Variant | null = null;
  if (!reviewed) {
    const { task } = await taskFor(pool, parent);
    const proposal = aiAvailable() ? await proposeVariant(owner, parent, task)
      : { note: "A checked follow-up is not available for this problem. It needs the tutor model, which is not configured." };
    if ("note" in proposal) {
      await transaction(async client => {
        const current = await ownSession(client, owner, parentId, true);
        await saveState(client, current, { state: { ...current.state, followUp: { ...current.state.followUp, status: "unavailable", note: proposal.note } } });
      });
      return view(pool, owner, parentId);
    }
    generated = proposal.variant;
  }
  const childId = await transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`tutor-start:${owner}`]);
    const { rows: again } = await client.query("SELECT id FROM tutor_sessions WHERE parent_id=$1 AND owner_id=$2 LIMIT 1", [parentId, owner]);
    if (again[0]) return again[0].id as string;
    const variantId = reviewed ? reviewed.id : `generated-${randomUUID()}`;
    // A reviewed follow-up the learner has already met is reopened as a repeat, never as a fresh first attempt.
    const seen: Row[] = (await client.query("SELECT * FROM tutor_sessions WHERE owner_id=$1 AND kind='followup' AND variant_id=$2 ORDER BY attempt DESC", [owner, variantId])).rows;
    const state = initialState();
    if (reviewed) state.pack = { taskId: reviewed.id, params: { lower: null }, form: 0 };
    state.followUp.generated = generated;
    state.reference = { status: "ready", note: reviewed ? "Reviewed practice problem." : "Model-proposed practice problem; its answer was re-solved independently, not reviewed by a person." };
    state.prior = { solutionSeen: seen.some(s => s.state.reveals.full), earlierAttempts: seen.length, parentSteps: parent.state.reveals.steps,
      earlierHelp: [...new Set(seen.flatMap(s => [...s.state.help, ...s.state.prior.earlierHelp]).filter(h => h !== "feedback"))] };
    const newId = randomUUID();
    await client.query(`INSERT INTO tutor_sessions(id,owner_id,parent_id,kind,pack_id,variant_id,attempt,mode,problem_text,state)
      VALUES($1,$2,$3,'followup',$4,$5,$6,'try',$7,$8)`,
      [newId, owner, parentId, reviewed?.id ?? null, variantId, seen.length + 1, reviewed ? reviewed.prompt! : generated!.prompt, JSON.stringify(state)]);
    return newId;
  });
  return view(pool, owner, childId);
}

const HELP_LABEL: Record<string, string> = {
  scoped_check: "a narrow check of one line or calculation", concept: "a concept explanation", hint: "a hint", step: "one or more worked steps",
  step_reason: "the reason for a worked step", full_solution: "the full worked solution", counterexample: "a pair of test inputs chosen by the tutor", trace: "a traced example",
};
const helpList = (kinds: string[]) => [...new Set(kinds)].filter(k => HELP_LABEL[k]).map(k => HELP_LABEL[k]!);
const named = (target: string) => TARGET_STATEMENTS[target] ?? { name: target || "the central decision", assisted: `Worked out ${target || "the central decision"} after help`, independent: `Showed ${target || "the central decision"}` };

function observe(row: Row): { statement: string | null; notes: string[] } {
  const st = row.state, notes: string[] = [];
  const first = st.attempts[0], obs = st.observation;
  if (st.prior.earlierAttempts > 0) notes.push(row.kind === "followup"
    ? "This problem had been opened before, so this is a repeat and not a fresh first attempt."
    : "This problem was attempted before; help from earlier attempts is not repeated here.");
  if (st.prior.solutionSeen) notes.push("The worked solution for this problem had already been opened.");
  if (obs?.uncertain) notes.push("Assessed by a model and not checked by a rule or a person.");
  if (row.kind === "original") {
    if (!obs) return { statement: null, notes };
    const t = named(obs.target), help = helpList(obs.help);
    if (obs.evidence === "bypassed") return { statement: `Completed the task by a route that did not call for ${t.name}; that reasoning was not assessed`, notes };
    if (obs.evidence !== "demonstrated") return { statement: `Completed the task; ${t.name} was not shown in the learner's own words, so it is not assessed`, notes };
    if (obs.afterCounterexample) return { statement: t.assisted, notes };
    return { statement: `${t.independent} on this task ${help.length ? `after ${help.join(", ")}` : "without help from this app"}`, notes };
  }
  if (!first) return { statement: null, notes };
  const t = named(first.target), help = helpList(first.helpBefore);
  const where = st.prior.earlierAttempts > 0 ? "on a repeated task" : "on an unfamiliar task";
  let statement: string;
  if (first.result === "supported" && first.targetEvidence === "bypassed") statement = `Completed the task by a route that did not call for ${t.name}; that reasoning was not assessed`;
  else if (first.result === "supported") statement = `${t.independent} ${where} ${first.assistedBefore ? `after ${help.join(", ")}` : "without a hint here"}`;
  else if (first.result === "supported_outcome") statement = `First attempt reached a correct result ${where} without the requested reason, so the reasoning is not assessed from it`;
  else if (first.result === "insufficient" || first.result === "outcome_right" || first.result === "outcome_wrong") statement = "First attempt gave a result without a general method, which is not enough to assess the reasoning";
  else if (first.result === "violates") statement = "First attempt produced correct output but broke a stated rule of the task";
  else statement = `First attempt ${where} used an approach that fails on some allowed inputs`;
  const later = helpList(st.help).filter(h => !help.includes(h));
  if (later.length) notes.push(`Help shown after the first attempt: ${later.join("; ")}.`);
  if (first.result !== "supported" && row.stage === "solved") notes.push("Reached a valid approach later, in practice after feedback. The first attempt above is kept as it was.");
  return { statement, notes };
}

export async function learningRecord(owner: string) {
  const { rows } = await pool.query("SELECT * FROM tutor_sessions WHERE owner_id=$1 ORDER BY created_at DESC, id", [owner]);
  const sessions = rows as Row[];
  // Evidence that would name the point of an unfinished follow-up is held back until its first attempt ends.
  const cueing = new Set(sessions.filter(s => s.kind === "followup" && s.state.attempts.length === 0).map(s => s.parent_id));
  const entries = [];
  for (const row of sessions) {
    const { task } = await taskFor(pool, row);
    const withheld = cueing.has(row.id) || (row.kind === "followup" && row.state.attempts.length === 0);
    const { statement, notes } = observe(row);
    entries.push({
      sessionId: row.id, kind: row.kind, task: task.label, attempt: row.attempt, startedAt: new Date(row.created_at).toISOString(),
      status: row.stage === "solved" ? "completed" : "in_progress",
      // For a follow-up this is the help shown before its first attempt; later help is listed in the notes.
      help: withheld ? [] : row.kind === "followup" ? helpList(row.state.attempts[0]?.helpBefore ?? row.state.help) : helpList(row.state.help),
      observation: withheld ? null : statement,
      notes: withheld ? ["Details are held back until the first attempt on your current follow-up is finished."] : notes,
      withheld,
    });
  }
  return { entries, note: "These are single observations from particular tasks, not grades or labels. \"Without help\" refers only to help shown by this app on that attempt; help from elsewhere is unknown." };
}
