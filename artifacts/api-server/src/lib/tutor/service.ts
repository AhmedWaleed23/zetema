import { randomUUID } from "node:crypto";
/**
 * Adaptive Python Tutor Session & Record Engine
 *
 * Sections in this module:
 * 1. Session state initialization & legacy v1 -> v2 JSONB migration (`fresh`, `upgrade`)
 * 2. View serialization & privacy stripping (`view`, `planView`, `presentTurn`)
 * 3. Optimistic draft saving & problem confirmation (`saveDraft`, `updateProblem`)
 * 4. Turn routing, worked-step reveals & local runner execution (`submitTurn`, `runAction`, `modelAction`)
 * 5. Anti-reskin follow-up generation & defect repair loop (`startFollowUp`)
 * 6. My Practice timeline with anti-cueing withholding & re-execution disputes (`learningRecord`, `disputeRecord`)
 */
import { pool } from "@workspace/db";
import {
  AppError,
  aiAvailable,
  requestStructured,
  reviewModel,
} from "../openrouter";
import {
  reserveInference,
  reserveInferenceWithin,
  finishInference,
  failInference,
} from "../inference-budget";
import { visibleProblem } from "../explanation-store";
import { failureCategory, failureNotice } from "../failure-category";
import { logger } from "../logger";
import {
  type Plan,
  type PlanCheck,
  type PlanRow,
  ensurePlan,
  getPlan,
  planKey,
  applyRepair,
  checkReport,
  caseLabel,
  planStalled,
  hasUnusableChecks,
  evidenceFloor,
  verifiedInputCount,
  waitForPlan,
  timeBound,
} from "./plan";
import { prewarmRunner, runPython } from "./runner";
import {
  TUTOR_PROMPT,
  tutorJsonSchema,
  type Assessment,
  type CaseView,
  type Evidence,
  type RunView,
  type TurnContext,
  evidenceForModel,
  evidenceOnly,
  gatherEvidence,
  rejectionAdvice,
  runnerOutcome,
  runView,
  validateTutor,
} from "./turn";
import { excludesHint, planHints, requestsConcreteStep, requestsHint, reviewHint, reviseHint, type HintRepairReason, type HintTactic } from "./hints";
import {
  type Branch,
  REVEAL_ONLY,
  SINGLE_PROBE,
  branchReply,
  statedValues,
  libraryEntry,
  matchLibrary,
  readPrediction,
} from "./library";
import {
  DEFECT_ADVICE,
  FOLLOW_PROMPT,
  FOLLOW_REPAIR_PROMPT,
  REPAIRABLE_DEFECTS,
  followIssuePaths,
  followJsonSchema,
  followRepairJsonSchema,
  followRepairSchema,
  followSchema,
  variantDefects,
  type ShortcutResult,
} from "./followup";

export type Action =
  "ask" | "explain" | "hint" | "check" | "run" | "step" | "all_steps" | "why";
export type Selection = {
  source: "problem" | "draft";
  text: string;
  line: number | null;
};
export type TurnInput = {
  turnId: string;
  revision: number;
  draft: string;
  action: Action;
  message: string;
  selection: Selection | null;
  input: string;
  stepIndex: number | null;
};
type StepView = {
  index: number;
  action: string;
  code: string | null;
  why: string | null;
  hasWhy: boolean;
};
type Reply = {
  kind:
    | "answer"
    | "explain"
    | "hint"
    | "question"
    | "predict"
    | "assess"
    | "steps"
    | "run"
    | "notice"
    | "legacy";
  text: string;
  scope: string | null;
  quote: string | null;
  cases: CaseView[];
  run: RunView | null;
  steps: StepView[];
  assessment: Assessment | null;
  basis: "model" | "executed" | "prepared" | "evidence" | "none";
  notice?: string;
};
type AttemptRecord = {
  turnId: string;
  revision: number;
  at: string;
  helpBefore: string[];
  output: "passed" | "failed" | "not_run" | "pending";
  passed: number;
  total: number;
  verdict: "solved" | "not_yet" | "none";
  constraints: string;
  idea: string;
  basis: string;
};
type State = {
  v: 2;
  planKey: string;
  version: number;
  versions: {
    version: number;
    text: string;
    at: string;
    reason: "confirmed" | "corrected" | "clarified";
  }[];
  reveals: {
    steps: number;
    why: number[];
    full: boolean;
    footholds: number;
    outlined?: number[];
  };
  prefs: { noCode: boolean };
  help: { kind: string; turnId: string; at: string }[];
  attempts: AttemptRecord[];
  pending: {
    turnId: string;
    revision: number;
    cases: CaseView[];
    library?: { entry: string; anchor: string };
  } | null;
  // A model label is a reading ("difficulty", "demonstrated"); it never becomes "supported" on its own.
  target: {
    decision: string;
    name: string;
    basis: "difficulty" | "demonstrated";
    quote: string;
    turnId: string;
  } | null;
  // "open": a failed run and a code pattern raised a library question. "supported" or "recognized":
  // the learner's own prediction, compared with the real run, settled which explanation fits.
  diagnosis: {
    entry: string;
    status: "open" | "supported" | "recognized";
    branch: Branch | null;
    probed: boolean;
    turnId: string;
    revision: number;
    anchor: string;
    at: string;
  } | null;
  faded: boolean;
  // Set when a run of the current draft matched every checked input on a dependable plan. It opens
  // a new problem without the model's verdict; acceptance of the attempt is recorded separately.
  practice?: { turnId: string; revision: number } | null;
  followUp: { status: "none" | "available" | "unavailable"; note: string };
  basis: {
    target: string;
    targetName: string;
    basis: string;
    same: string;
    changed: string;
    shortcut: string;
  } | null;
  prior: {
    solutionSeen: boolean;
    earlierAttempts: number;
    parentSteps: number;
  };
  dispute: { note: string; at: string; recheck: string } | null;
  legacy: {
    mode: string;
    help: string[];
    stepsShown: number;
    fullShown: boolean;
    attempts: number;
    solved: boolean;
  } | null;
};
type Row = {
  id: string;
  owner_id: string;
  problem_id: string | null;
  submission_id: string | null;
  parent_id: string | null;
  kind: "original" | "followup";
  variant_id: string | null;
  attempt: number;
  mode: string;
  stage: "working" | "solved";
  problem_text: string;
  draft: string;
  revision: number;
  state: State;
  created_at: Date;
  updated_at: Date;
};
type TurnRow = {
  id: string;
  seq: number;
  revision: number;
  kind: string;
  status: string;
  request: any;
  reply: any;
  evidence: any;
  created_at: Date;
  completed_at: Date | null;
};
type Db = {
  query: (
    text: string,
    values?: unknown[],
  ) => Promise<{ rows: any[]; rowCount: number | null }>;
};
const PENDING_MS = Number(process.env.EXPLAINIT_TURN_STALE_MS ?? 120_000);
const MAX_TRIES = 3;
const MODEL_ACTIONS: Action[] = ["ask", "explain", "hint", "check"];
const now = () => new Date().toISOString();

function fresh(text: string): State {
  return {
    v: 2,
    planKey: planKey(text),
    version: 1,
    versions: [{ version: 1, text, at: now(), reason: "confirmed" }],
    reveals: { steps: 0, why: [], full: false, footholds: 0 },
    prefs: { noCode: false },
    help: [],
    attempts: [],
    pending: null,
    target: null,
    diagnosis: null,
    faded: false,
    followUp: { status: "none", note: "" },
    basis: null,
    prior: { solutionSeen: false, earlierAttempts: 0, parentSteps: 0 },
    dispute: null,
    legacy: null,
  };
}
// Legacy v1 sessions stored flat `reveals` / `help` / `attempts` blobs; normalize them into
// the v2 summary shape without discarding existing transcripts or requiring destructive migrations.
function upgrade(row: Row): State {
  const old = row.state as any;
  if (old?.v === 2) return { diagnosis: null, ...old };
  const state = fresh(row.problem_text);
  state.prior = {
    solutionSeen: !!old?.prior?.solutionSeen || !!old?.reveals?.full,
    earlierAttempts: old?.prior?.earlierAttempts ?? 0,
    parentSteps: old?.prior?.parentSteps ?? 0,
  };
  state.legacy = {
    mode: row.mode,
    help: [
      ...new Set<string>([
        ...(old?.help ?? []),
        ...(old?.prior?.earlierHelp ?? []),
      ]),
    ].filter((h) => h !== "feedback"),
    stepsShown: old?.reveals?.steps ?? 0,
    fullShown: !!old?.reveals?.full,
    attempts: (old?.attempts ?? []).length,
    solved: row.stage === "solved",
  };
  if (row.stage === "solved" && row.kind === "original")
    state.followUp = { status: "available", note: "" };
  return state;
}

async function ownSession(
  db: Db,
  owner: string,
  id: string,
  lock = false,
): Promise<Row> {
  const { rows } = await db.query(
    `SELECT * FROM tutor_sessions WHERE id=$1 AND owner_id=$2${lock ? " FOR UPDATE" : ""}`,
    [id, owner],
  );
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
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
async function saveState(
  db: Db,
  row: Row,
  patch: {
    state?: State;
    draft?: string;
    revision?: number;
    stage?: string;
    problemText?: string;
  },
) {
  await db.query(
    "UPDATE tutor_sessions SET state=$2,draft=$3,revision=$4,stage=$5,problem_text=$6,updated_at=now() WHERE id=$1",
    [
      row.id,
      JSON.stringify(patch.state ?? upgrade(row)),
      patch.draft ?? row.draft,
      patch.revision ?? row.revision,
      patch.stage ?? row.stage,
      patch.problemText ?? row.problem_text,
    ],
  );
}
async function insertTurn(
  db: Db,
  row: Row,
  turn: {
    id: string;
    kind: string;
    status: string;
    revision: number;
    request: unknown;
    reply: unknown;
    evidence: unknown;
  },
) {
  await db.query(
    `INSERT INTO tutor_turns(id,session_id,owner_id,seq,revision,kind,status,request,reply,evidence,completed_at)
    VALUES($1,$2,$3,(SELECT COALESCE(max(seq),0)+1 FROM tutor_turns WHERE session_id=$2),$4,$5,$6,$7,$8,$9,CASE WHEN $6='pending' THEN NULL ELSE now() END)`,
    [
      turn.id,
      row.id,
      row.owner_id,
      turn.revision,
      turn.kind,
      turn.status,
      JSON.stringify(turn.request),
      turn.reply && JSON.stringify(turn.reply),
      turn.evidence && JSON.stringify(turn.evidence),
    ],
  );
}

const clarified = (state: State) =>
  state.versions[state.versions.length - 1]!.reason === "clarified";
function dependable(plan: Plan | null, check: PlanCheck | null, state: State) {
  if (
    !plan ||
    !check ||
    (plan.ambiguity && !clarified(state)) ||
    !check.referenceOk ||
    (plan.entry?.kind === "class" && !check.coverage)
  )
    return false;
  return (
    plan.language !== "python" ||
    (check.executable && evidenceFloor(check).met)
  );
}
function planView(planRow: PlanRow | null, state: State) {
  const base = {
    question: null as string | null,
    retryable: false,
    retryAfter: null as string | null,
    language: "python" as "python" | "text",
    title: null as string | null,
    canCheck: false,
    checkedCases: 0,
    stepsAvailable: false,
    nextContainsAnswer: false,
    singleStep: false,
    runTemplate: null as string | null,
    limits: [] as string[],
  };
  if (!planRow)
    return {
      ...base,
      status: "preparing" as const,
      note: "The tutor is reading the problem.",
    };
  if (planRow.status === "preparing") {
    return planStalled(planRow)
      ? {
          ...base,
          status: "failed" as const,
          note: "Preparing for this problem was interrupted. Your work is saved.",
          retryable: true,
        }
      : {
          ...base,
          status: "preparing" as const,
          note: "The tutor is reading the problem. You can start writing or ask a question now.",
        };
  }
  if (planRow.status === "failed" || !planRow.plan || !planRow.checks) {
    return {
      ...base,
      status: "failed" as const,
      note:
        planRow.failure?.notice ??
        "The tutor could not prepare for this problem.",
      retryable: planRow.failure?.retryable !== false && aiAvailable(),
      retryAfter: (planRow.failure as any)?.retryAfter ?? null,
    };
  }
  const plan = planRow.plan,
    check = planRow.checks,
    verified = check.cases.filter((c) => c.status === "verified");
  const next = plan.steps[state.reveals.steps];
  const example = verified.find((c) => c.source === "statement" && !c.scenario?.setup.length);
  const ready = {
    ...base,
    language: plan.language,
    title: plan.title,
    canCheck: dependable(plan, check, state),
    checkedCases: verifiedInputCount(check),
    stepsAvailable:
      check.referenceOk && !plan.missing_starter?.length && state.reveals.steps < plan.steps.length,
    nextContainsAnswer:
      !!next?.contains_answer ||
      (!!next && state.reveals.steps === plan.steps.length - 1),
    singleStep: plan.steps.length === 1,
    limits: plan.constraints
      .filter((c) => c.source === "stated")
      .map((c) => c.text),
    runTemplate:
      plan.language === "python" && plan.entry
        ? example
          ? caseLabel(plan, example)
          : `${plan.entry.name}(${plan.entry.params.join(", ")})`
        : null,
  };
  if (plan.ambiguity && !clarified(state))
    return {
      ...ready,
      status: "needs_clarification" as const,
      question: plan.ambiguity.question,
      note: "The tutor flagged a possible missing requirement. You can still run verified cases and ask questions. A final judgement waits until the requirement is clear.",
    };
  const retryable = !!planRow.owner_id && aiAvailable() && hasUnusableChecks(planRow);
  if (!check.referenceOk)
    return {
      ...ready,
      status: "limited" as const,
      retryable,
      stepsAvailable: false,
      note: "The tutor's own solution did not pass its checks, so it is not used: worked steps are unavailable and attempts are not marked right or wrong. Questions, explanations and running your code still work.",
    };
  if (plan.language === "python" && !ready.canCheck)
    return {
      ...ready,
      status: "limited" as const,
      retryable,
      note:
        ready.checkedCases === 0
          ? "The tutor could not verify any test inputs for this problem. Automatic judging is unavailable. You can still ask questions or use Run with your own input."
          : plan.entry?.kind === "class" && (!check.coverage?.declared || check.coverage.missing.length)
          ? `The verified tests cover only part of this class exercise${check.coverage?.missing.length ? ` (${check.coverage.missing.join(", ")} still need checks)` : ""}. You can see what ran while a full verdict is unavailable.`
          : ready.checkedCases >= 3
          ? `The ${ready.checkedCases} verified test inputs all have the same expected result, which is too little to call an attempt right or wrong. Checking still shows what your code returned on them, and you can ask questions and run your code.`
          : `Only ${ready.checkedCases} distinct test inputs were verified, and a right-or-wrong judgement needs at least three. Checking still shows what your code returned on them, and you can ask questions and run your code.`,
    };
  // When the assignment names no function or class, the learner has to be told what the checks call.
  const text = state.versions[state.versions.length - 1]!.text;
  const unnamed = plan.language === "python" && plan.entry && !new RegExp(`\\b${plan.entry.name}\\b`).test(text);
  const uncoveredReqs = check.requirementCoverage?.missing ?? [];
  const uncoveredNote = uncoveredReqs.length
    ? `Unchecked stated ${uncoveredReqs.length === 1 ? "requirement" : "requirements"} (no verified test case covers ${uncoveredReqs.length === 1 ? "it" : "them"} yet): ${uncoveredReqs.map((r) => `"${r.replace(/\.$/, "")}"`).join("; ")}.`
    : "";
  return {
    ...ready,
    status: "ready" as const,
    note:
      plan.language !== "python"
        ? "This task is not checked by running code; the tutor reasons about written answers."
        : [
            unnamed
              ? `Your assignment does not name a ${plan.entry!.kind === "class" ? "class" : "function"}, and checks here cannot type input for a program. To have your work checked, put it in ${plan.entry!.kind === "class" ? `a class ${plan.entry!.name}` : `a function ${plan.entry!.name}(${plan.entry!.params.join(", ")}) that returns its result`}. Check my attempt shows the exact value expected on the first input that differs.`
              : "",
            uncoveredNote,
          ].filter(Boolean).join(" "),
  };
}

function presentTurn(t: TurnRow, row: Row) {
  const req = t.request ?? {},
    stored = t.reply;
  const age =
    Date.now() - new Date(t.evidence?.startedAt ?? t.created_at).getTime();
  const status =
    t.status === "pending" && age > PENDING_MS
      ? "retryable"
      : t.status === "unavailable"
        ? "failed"
        : t.status === "stale"
          ? "superseded"
          : t.status;
  let reply: Reply | null = null;
  if (t.status === "delivered" && stored) {
    reply = stored.kind
      ? stored
      : {
          kind: "legacy",
          text: stored.text ?? "",
          scope: stored.scope ?? null,
          quote: null,
          cases: [],
          run: null,
          assessment: null,
          basis: "none",
          steps: (stored.steps ?? []).map((s: any) => ({
            index: s.index,
            action: s.show,
            code: s.code ?? null,
            why: null,
            hasWhy: false,
          })),
        };
  }
  return {
    id: t.id,
    kind: t.kind,
    action: (req.action ??
      (t.kind === "reveal"
        ? "step"
        : t.kind === "attempt"
          ? "check"
          : "ask")) as Action,
    status,
    revision: t.revision,
    message: req.message ?? "",
    selection: req.selection ?? null,
    input: req.input ?? null,
    reply,
    notice:
      status === "retryable" && t.status === "pending"
        ? "This reply was interrupted. Your work is saved."
        : (stored?.notice ?? null),
    retryAfter: stored?.retryAfter ?? null,
    fromEarlierDraft:
      t.status === "delivered" &&
      typeof req.draft === "string" &&
      req.draft !== row.draft &&
      !!reply &&
      ["assess", "predict", "run"].includes(reply.kind),
    hasSnapshot: typeof req.draft === "string",
    problemVersion: req.version ?? 1,
    createdAt: new Date(t.created_at).toISOString(),
  };
}

async function view(db: Db, owner: string, id: string) {
  const row = await ownSession(db, owner, id);
  const state = upgrade(row);
  let planRow = await getPlan(owner, state.planKey);
  if (!planRow) planRow = await ensurePlan(owner, row.problem_text);
  const { rows: turns } = await db.query(
    "SELECT * FROM tutor_turns WHERE session_id=$1 ORDER BY seq",
    [id],
  );
  const root = row.kind === "followup" ? row.parent_id : row.id;
  const children: Row[] = (
    await db.query(
      "SELECT * FROM tutor_sessions WHERE parent_id=$1 AND owner_id=$2 ORDER BY attempt DESC",
      [root, owner],
    )
  ).rows;
  const open = children.find(
    (c) =>
      c.id !== row.id &&
      upgrade(c).attempts.length === 0 &&
      c.stage !== "solved",
  );
  const plan = planRow.status === "ready" ? planRow.plan : null;
  const pv = planView(planRow, state);
  const canFollow =
    row.kind === "original"
      ? row.stage === "solved" || !!state.practice
      : state.attempts.length > 0;
  const steps =
    plan && planRow.checks?.referenceOk
      ? plan.steps
          .slice(0, state.reveals.steps)
          .map((s, i) => ({
            index: i + 1,
            action: s.action,
            code: s.code || null,
            why: state.reveals.why.includes(i + 1) ? s.why : null,
            hasWhy: !!s.why,
          }))
      : [];
  return {
    id: row.id,
    kind: row.kind,
    stage: row.stage,
    attempt: row.attempt,
    parentSessionId: row.parent_id,
    problem: {
      title:
        pv.title ??
        (row.kind === "followup" ? "A new problem" : "Your problem"),
      text: row.problem_text,
      version: state.version,
    },
    draft: row.draft,
    revision: row.revision,
    plan: pv,
    steps: { shown: steps, full: state.reveals.full },
    turns: (turns as TurnRow[]).map((t) => presentTurn(t, row)),
    preferences: { noCode: state.prefs.noCode },
    followUp: {
      status: open
        ? ("started" as const)
        : !canFollow
          ? ("none" as const)
          : state.followUp.status === "unavailable"
            ? ("unavailable" as const)
            : ("available" as const),
      sessionId: open?.id ?? null,
      note: state.followUp.note,
    },
    firstAttemptRecorded: state.attempts.length > 0,
    priorExposure: {
      solutionSeen: state.prior.solutionSeen,
      earlierAttempts: state.prior.earlierAttempts,
    },
    legacy: !!state.legacy,
    // The worked-solution page is only linked once the whole solution has been shown here.
    solutionProblemId:
      state.reveals.full && row.kind === "original" ? row.problem_id : null,
    runtime: { ai: aiAvailable(), model: aiAvailable() ? reviewModel() : null },
  };
}
export const getSession = (owner: string, id: string) => view(pool, owner, id);

export async function startSession(
  owner: string,
  input: { problemId?: string; submissionId?: string; restartOf?: string },
) {
  const id = await transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `tutor-start:${owner}`,
    ]);
    let base: Pick<
        Row,
        | "problem_id"
        | "submission_id"
        | "parent_id"
        | "kind"
        | "variant_id"
        | "problem_text"
      >,
      carried: State | null = null;
    if (input.restartOf) {
      const prior = await ownSession(client, owner, input.restartOf);
      base = prior;
      carried = upgrade(prior);
    } else if (input.problemId) {
      const p = await visibleProblem(input.problemId, owner);
      base = {
        problem_id: p.id,
        submission_id: null,
        parent_id: null,
        kind: "original",
        variant_id: null,
        problem_text: p.data.text,
      };
    } else if (input.submissionId) {
      const { rows } = await client.query(
        "SELECT * FROM submissions WHERE id=$1 AND owner_id=$2",
        [input.submissionId, owner],
      );
      if (!rows[0]) throw new AppError(404, "Confirmed problem not found.");
      base = {
        problem_id: rows[0].problem_id,
        submission_id: rows[0].id,
        parent_id: null,
        kind: "original",
        variant_id: null,
        problem_text: rows[0].text,
      };
    } else throw new AppError(400, "Choose a problem to practise.");

    const same =
      base.kind === "followup"
        ? ["variant_id", base.variant_id]
        : base.submission_id
          ? ["submission_id", base.submission_id]
          : ["problem_id", base.problem_id];
    const earlier: Row[] = (
      await client.query(
        `SELECT * FROM tutor_sessions WHERE owner_id=$1 AND kind=$2 AND ${same[0]}=$3 ORDER BY attempt DESC`,
        [owner, base.kind, same[1]],
      )
    ).rows;
    if (earlier[0] && !input.restartOf) return earlier[0].id as string;

    const state = fresh(base.problem_text);
    const seen = base.problem_id
      ? (
          await client.query(
            `SELECT 1 FROM solution_exposures WHERE owner_id=$1 AND problem_id=$2
      UNION ALL SELECT 1 FROM explanations WHERE author_id=$1 AND problem_id=$2`,
            [owner, base.problem_id],
          )
        ).rowCount! > 0
      : false;
    state.prior = {
      solutionSeen:
        seen ||
        earlier.some(
          (e) => upgrade(e).reveals.full || upgrade(e).prior.solutionSeen,
        ),
      earlierAttempts: earlier.length,
      parentSteps: carried?.prior.parentSteps ?? 0,
    };
    if (carried) state.basis = carried.basis;
    const newId = randomUUID();
    await client.query(
      `INSERT INTO tutor_sessions(id,owner_id,problem_id,submission_id,parent_id,kind,variant_id,attempt,mode,problem_text,state)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'try',$9,$10)`,
      [
        newId,
        owner,
        base.problem_id,
        base.submission_id,
        base.parent_id,
        base.kind,
        base.variant_id,
        earlier.length + 1,
        base.problem_text,
        JSON.stringify(state),
      ],
    );
    return newId;
  });
  const row = await ownSession(pool, owner, id);
  // Preparation starts with the workspace; the student never has to ask for it.
  await ensurePlan(owner, row.problem_text);
  prewarmRunner();
  return view(pool, owner, id);
}

export async function saveDraft(
  owner: string,
  id: string,
  draft: string,
  expectedRevision: number,
) {
  await transaction(async (client) => {
    const row = await ownSession(client, owner, id, true);
    if (row.revision !== expectedRevision)
      throw new AppError(
        409,
        "Your attempt changed in another tab. Reload to continue from the latest saved version.",
        "revision_conflict",
      );
    if (row.draft !== draft)
      await saveState(client, row, { draft, revision: row.revision + 1 });
  });
  return view(pool, owner, id);
}

// Retries preparation after a failure or an interrupted run. A plan that is ready or under way is left alone.
export async function retryPlan(owner: string, id: string) {
  const row = await ownSession(pool, owner, id);
  await ensurePlan(owner, row.problem_text, true);
  return view(pool, owner, id);
}

// A correction or an answer to the tutor's one open question makes a new problem version with its own plan.
// Earlier replies stay in the transcript, marked with the version they were about.
export async function updateProblem(
  owner: string,
  id: string,
  input: { text?: string; clarification?: string },
) {
  await transaction(async (client) => {
    const row = await ownSession(client, owner, id, true);
    if (row.kind === "followup")
      throw new AppError(
        409,
        "The wording of an independent practice problem is fixed so your first attempt can be recorded fairly.",
        "followup_fixed",
      );
    const state = upgrade(row);
    const plan = (await getPlan(owner, state.planKey))?.plan;
    let text: string, reason: "corrected" | "clarified";
    if (input.clarification?.trim()) {
      if (!plan?.ambiguity)
        throw new AppError(
          409,
          "There is no open question about this problem.",
        );
      text = `${row.problem_text.trim()}\n\nClarification from the student. ${plan.ambiguity.question} ${input.clarification.trim()}`;
      reason = "clarified";
    } else if (input.text?.trim()) {
      text = input.text.trim();
      reason = "corrected";
    } else
      throw new AppError(
        400,
        "Give the corrected problem text or an answer to the open question.",
      );
    if (text === row.problem_text) return;
    state.version += 1;
    state.versions.push({ version: state.version, text, at: now(), reason });
    state.planKey = planKey(text);
    state.reveals = { steps: 0, why: [], full: false, footholds: 0 };
    state.pending = null;
    await insertTurn(client, row, {
      id: `version-${randomUUID()}`,
      kind: "version",
      status: "delivered",
      revision: row.revision,
      request: { action: "ask", version: state.version },
      reply: note(
        reason === "clarified"
          ? "Thanks. The tutor is preparing again with your answer. Replies above were about the earlier wording."
          : "The problem text was corrected. The tutor is preparing again; replies above were about the earlier wording.",
      ),
      evidence: null,
    });
    await saveState(client, row, {
      state,
      problemText: text,
      stage: "working",
    });
  });
  const row = await ownSession(pool, owner, id);
  await ensurePlan(owner, row.problem_text);
  return view(pool, owner, id);
}

const note = (text: string, kind: Reply["kind"] = "notice"): Reply => ({
  kind,
  text,
  scope: null,
  quote: null,
  cases: [],
  run: null,
  steps: [],
  assessment: null,
  basis: "none",
});
const addHelp = (state: State, kind: string, turnId: string) => {
  state.help.push({ kind, turnId, at: now() });
};

function typedRevealAmount(message: string): "next" | "all" | null {
  // Only a direct request can reveal steps. Match the entire message so a
  // quotation, negation or a later qualification cannot authorize a reveal.
  const text = message.trim().toLowerCase().replace(/\s+/g, " ");
  const request =
    /^(?:please[ ,]+)?(?:(?:(?:can|could|would|will) you )?(?:(?:just|only) )?(?:show(?: me)?|give me)|(?:let me|(?:can|could|may) i|i (?:want to|would like to)) see)(?: please)? /;
  if (!request.test(text)) return null;
  const scope = text
    .replace(request, "")
    .replace(/[.!?]+$/, "")
    .replace(/,? please$/, "");
  const solution =
    /^(?:the )?(?:(?:full|whole|entire|rest of the) )?(?:worked )?solution(?: now)?(?:,? (?:with|including) (?:the )?code)?$/;
  const allSteps =
    /^(?:all (?:of )?(?:the )?|the (?:rest|remainder) of the )(?:remaining )?(?:worked )?steps$/;
  if (solution.test(scope) || allSteps.test(scope))
    return "all";
  const singleStep =
    /^(?:(?:just|only) )?(?:the next|next|a(?: single)?|one(?: more)?|another) (?:worked )?step(?: only)?$/;
  if (singleStep.test(scope))
    return "next";
  return null;
}

const REVEAL_BUTTONS: Partial<Record<Action, "next" | "all" | "why">> = {
  step: "next",
  all_steps: "all",
  why: "why",
};

// The same function serves the step buttons and direct typed requests.
function revealSteps(
  state: State,
  planRow: PlanRow | null,
  amount: "next" | "all" | "why",
  turnId: string,
  followUp: boolean,
  index?: number | null,
): Reply {
  const plan = planRow?.status === "ready" ? planRow.plan : null;
  if (!plan)
    return note(
      planRow?.status === "preparing"
        ? "Worked steps are not ready yet: the tutor is still preparing for this problem. Try again in a moment."
        : "Worked steps are not available because the tutor could not prepare for this problem.",
    );
  if (plan.missing_starter?.length)
    return note("Worked steps are unavailable while the course starter code is missing.");
  if (!planRow!.checks?.referenceOk)
    return note(
      "Worked steps are not available: the tutor's own solution did not pass its checks, so it is not shown.",
    );
  const stepView = (i: number, why: boolean): StepView => ({
    index: i + 1,
    action: plan.steps[i]!.action,
    code: plan.steps[i]!.code || null,
    why: why ? plan.steps[i]!.why : null,
    hasWhy: !!plan.steps[i]!.why,
  });
  const shown = (text: string, steps: StepView[]): Reply => ({
    ...note(text, "steps"),
    steps,
    basis: "prepared",
  });
  if (amount === "why") {
    const i = (index ?? state.reveals.steps) - 1;
    if (i < 0 || i >= state.reveals.steps)
      return note("That step has not been shown yet.");
    if (!state.reveals.why.includes(i + 1)) {
      state.reveals.why.push(i + 1);
      addHelp(state, "step_reason", turnId);
    }
    return shown(`Why step ${i + 1} works`, [stepView(i, true)]);
  }
  if (state.reveals.steps >= plan.steps.length)
    return note("Every worked step has already been shown.");
  if (amount === "all") {
    const from = state.reveals.steps;
    state.reveals.steps = plan.steps.length;
    state.reveals.full = true;
    addHelp(state, "full_solution", turnId);
    return shown(
      "Here is the rest of the worked solution.",
      plan.steps.slice(from).map((_, k) => stepView(from + k, false)),
    );
  }
  if (
    followUp &&
    state.prior.parentSteps > 0 &&
    !state.faded &&
    state.reveals.steps === 0
  ) {
    state.faded = true;
    return note(
      "Before I show a step: write the first thing you would do, even roughly. If you would still like the step, ask again and I will show it.",
      "question",
    );
  }
  const i = state.reveals.steps;
  // A step that carries half or more of the solution's code is first described without it. The
  // final step and steps marked as containing the answer already ask for consent in the workspace.
  const lines = (code: string) => code.split("\n").filter((l) => l.trim()).length;
  const outlined = state.reveals.outlined ?? [];
  if (
    i < plan.steps.length - 1 &&
    !plan.steps[i]!.contains_answer &&
    !outlined.includes(i) &&
    lines(plan.reference) >= 4 &&
    lines(plan.steps[i]!.code) * 2 >= lines(plan.reference)
  ) {
    state.reveals.outlined = [...outlined, i];
    addHelp(state, "step_outline", turnId);
    return shown(
      `Step ${i + 1}, described without its code because it carries most of the solution. Try writing it yourself; ask for the step again if you want to see the code.`,
      [{ ...stepView(i, false), code: null }],
    );
  }
  state.reveals.steps += 1;
  if (state.reveals.steps === plan.steps.length) state.reveals.full = true;
  addHelp(state, state.reveals.full ? "full_solution" : "step", turnId);
  return shown(`Step ${i + 1}`, [stepView(i, false)]);
}

type Started = {
  row: Row;
  state: State;
  request: any;
  revision: number;
  tries: number;
};
type Outcome =
  | {
      status: "delivered";
      reply: Reply;
      kind: string;
      evidence: Record<string, unknown>;
      apply?: (state: State, earlier: boolean) => { solved?: boolean } | void;
    }
  | {
      status: "retryable" | "failed";
      notice: string;
      retryAfter: string | null;
      classification: string;
    };

// Executes one learner turn idempotently: `input.turnId` deduplicates client retries, while
// `input.revision` prevents running checks against a stale draft during concurrent tab edits.
export async function submitTurn(owner: string, id: string, input: TurnInput) {
  const started = await transaction<Started | null>(async (client) => {
    const row = await ownSession(client, owner, id, true);
    const state = upgrade(row);
    const existing: TurnRow | undefined = (
      await client.query(
        "SELECT * FROM tutor_turns WHERE session_id=$1 AND id=$2 FOR UPDATE",
        [id, input.turnId],
      )
    ).rows[0];
    if (existing) {
      // The same id is the same logical action: it is only run again when its earlier run did not deliver.
      const interrupted =
        existing.status === "pending" &&
        Date.now() -
          new Date(
            existing.evidence?.startedAt ?? existing.created_at,
          ).getTime() >
          PENDING_MS;
      const tries = existing.evidence?.tries ?? 1;
      if (
        !(existing.status === "retryable" || interrupted) ||
        tries >= MAX_TRIES
      )
        return null;
      await client.query(
        "UPDATE tutor_turns SET status='pending',reply=NULL,evidence=$3,completed_at=NULL WHERE session_id=$1 AND id=$2",
        [
          id,
          input.turnId,
          JSON.stringify({ tries: tries + 1, startedAt: now() }),
        ],
      );
      return {
        row,
        state,
        request: existing.request,
        revision: existing.revision,
        tries: tries + 1,
      };
    }
    const revealAmount =
      input.action === "ask"
        ? typedRevealAmount(input.message)
        : REVEAL_BUTTONS[input.action];
    if (!revealAmount && MODEL_ACTIONS.includes(input.action)) {
      const inflight: TurnRow[] = (
        await client.query(
          "SELECT * FROM tutor_turns WHERE session_id=$1 AND status='pending' AND kind<>'run'",
          [id],
        )
      ).rows;
      if (
        inflight.some(
          (t) =>
            Date.now() -
              new Date(t.evidence?.startedAt ?? t.created_at).getTime() <
            PENDING_MS,
        )
      )
        throw new AppError(
          409,
          "A reply is still being prepared. Your work is saved.",
          "reply_pending",
        );
    }
    if (input.revision !== row.revision)
      throw new AppError(
        409,
        "Your attempt changed in another tab. Reload to continue from the latest saved version.",
        "revision_conflict",
      );
    const revision =
      input.draft === row.draft ? row.revision : row.revision + 1;
    const request = {
      action: input.action,
      message: input.message,
      selection: input.selection,
      input: input.input,
      stepIndex: input.stepIndex,
      draft: input.draft,
      version: state.version,
    };
    if (revealAmount) {
      const reply = revealSteps(
        state,
        await getPlan(owner, state.planKey),
        revealAmount,
        input.turnId,
        row.kind === "followup",
        input.stepIndex,
      );
      await insertTurn(client, row, {
        id: input.turnId,
        kind: "reveal",
        status: "delivered",
        revision,
        request,
        reply,
        evidence: null,
      });
      await saveState(client, row, { state, draft: input.draft, revision });
      return null;
    }
    if (input.action === "check") {
      // The attempt is on record before anything evaluates it.
      state.attempts.push({
        turnId: input.turnId,
        revision,
        at: now(),
        helpBefore: [...new Set(state.help.map((h) => h.kind))],
        output: "pending",
        passed: 0,
        total: 0,
        verdict: "none",
        constraints: "not_assessed",
        idea: "not_assessed",
        basis: "none",
      });
    }
    await insertTurn(client, row, {
      id: input.turnId,
      kind: input.action,
      status: "pending",
      revision,
      request,
      reply: null,
      evidence: { tries: 1, startedAt: now() },
    });
    await saveState(client, row, { state, draft: input.draft, revision });
    return { row, state, request, revision, tries: 1 };
  });
  if (started) await finishTurn(owner, id, input.turnId, started);
  return view(pool, owner, id);
}

async function finishTurn(
  owner: string,
  id: string,
  turnId: string,
  s: Started,
) {
  const began = Date.now();
  let outcome: Outcome,
    diagnostics: Record<string, unknown> = {};
  try {
    const result =
      s.request.action === "run"
        ? await runAction(s)
        : await modelAction(owner, turnId, s);
    outcome = result.outcome;
    diagnostics = result.diagnostics;
  } catch (error) {
    outcome = {
      status: "retryable",
      notice:
        "Something went wrong while preparing this reply. Your work is saved.",
      retryAfter: null,
      classification: "internal",
    };
    diagnostics = { error: (error as Error).message };
  }
  await transaction(async (client) => {
    const current = await ownSession(client, owner, id, true);
    const { rows } = await client.query(
      "SELECT status,evidence FROM tutor_turns WHERE session_id=$1 AND id=$2 FOR UPDATE",
      [id, turnId],
    );
    if (
      rows[0]?.status !== "pending" ||
      (rows[0].evidence?.tries ?? 1) !== s.tries
    )
      return;
    if (outcome.status !== "delivered") {
      await client.query(
        "UPDATE tutor_turns SET status=$3,reply=$4,evidence=$5,completed_at=now() WHERE session_id=$1 AND id=$2",
        [
          id,
          turnId,
          s.tries >= MAX_TRIES && outcome.status === "retryable"
            ? "failed"
            : outcome.status,
          JSON.stringify({
            notice: outcome.notice,
            retryAfter: outcome.retryAfter,
          }),
          JSON.stringify({
            tries: s.tries,
            classification: outcome.classification,
          }),
        ],
      );
      return;
    }
    const state = upgrade(current),
      earlier = current.draft !== s.request.draft;
    const applied = outcome.apply?.(state, earlier);
    await client.query(
      "UPDATE tutor_turns SET status='delivered',reply=$3,evidence=$4,completed_at=now() WHERE session_id=$1 AND id=$2",
      [
        id,
        turnId,
        JSON.stringify(outcome.reply),
        JSON.stringify({
          ...outcome.evidence,
          tries: s.tries,
          fromEarlierDraft: earlier,
        }),
      ],
    );
    await saveState(client, current, {
      state,
      stage: applied && applied.solved ? "solved" : current.stage,
    });
  });
  // Diagnostics name the stage, the evidence basis and timings; they never carry student text or code.
  logger.info(
    {
      stage: "tutor_turn",
      turnId,
      action: s.request.action,
      outcome: outcome.status,
      tries: s.tries,
      ms: Date.now() - began,
      ...(outcome.status === "delivered"
        ? { reply: outcome.reply.kind, basis: outcome.reply.basis }
        : { classification: outcome.classification }),
      ...diagnostics,
    },
    "tutor turn finished",
  );
}

async function runAction(
  s: Started,
): Promise<{ outcome: Outcome; diagnostics: Record<string, unknown> }> {
  const input = String(s.request.input ?? "").trim();
  const result = await runPython({
    code: s.request.draft,
    calls: input ? [{ expr: input, trace: true }] : [],
    traceRows: 60,
  });
  const run = runView(input || null, result);
  const text =
    run.status === "ok"
      ? input
        ? "Your code was run on that input."
        : "Your code was run from top to bottom."
      : run.status === "syntax"
        ? "Your code could not start because it does not parse as Python."
        : run.status === "unavailable"
          ? "The code runner is not available right now. Your code was not run."
          : run.status === "timeout" || run.status === "stopped"
            ? "The run was stopped before it finished."
            : "Your code raised an error on that input.";
  return {
    outcome: {
      status: "delivered",
      kind: "run",
      reply: {
        ...note(text, "run"),
        run,
        basis: run.status === "unavailable" ? "none" : "executed",
      },
      evidence: { runnerMs: result.ms, runStatus: run.status },
    },
    diagnostics: { runnerMs: result.ms, runStatus: run.status },
  };
}

const HELP_FOR: Record<string, string | null> = {
  answer: "scoped_answer",
  explain: "explanation",
  hint: "hint",
  ask: null,
  predict: "counterexample",
  review_prediction: "feedback",
  assess: "feedback",
};
const KIND_FOR: Record<string, Reply["kind"]> = {
  answer: "answer",
  explain: "explain",
  hint: "hint",
  ask: "question",
  predict: "predict",
  review_prediction: "answer",
  assess: "assess",
};

async function modelAction(
  owner: string,
  turnId: string,
  s: Started,
): Promise<{ outcome: Outcome; diagnostics: Record<string, unknown> }> {
  const { request, row, state } = s,
    action = request.action as TurnContext["action"];
  let planRow = await getPlan(owner, state.planKey);
  const waitBegan = Date.now();
  if (planRow?.status === "preparing") {
    await waitForPlan(planRow, 75_000);
    planRow = await getPlan(owner, state.planKey);
  }
  const plan = planRow?.status === "ready" ? planRow.plan : null,
    check = planRow?.status === "ready" ? planRow.checks : null;
  const runBegan = Date.now();
  const evidence =
    plan && check && planRow
      ? await gatherEvidence(planRow.id, plan, check, request.draft)
      : null;
  const runnerMs = Date.now() - runBegan;
  const { rows: history } = await pool.query(
    "SELECT * FROM tutor_turns WHERE session_id=$1 AND status='delivered' AND id<>$2 ORDER BY seq DESC LIMIT 8",
    [row.id, turnId],
  );
  const lastModel = (history as TurnRow[]).find(
    (t) => t.reply?.basis === "model",
  );
  const pending =
    state.pending && state.pending.revision === s.revision
      ? state.pending
      : null;
  const ctx: TurnContext = {
    hasPendingPrediction: !!pending,
    plan,
    check,
    dependable: dependable(plan, check, state),
    evidence,
    action,
    draft: request.draft,
    message: request.message ?? "",
    selection: request.selection?.text ?? "",
    problem: row.problem_text,
    stepsShown: state.reveals.steps,
    fullShown: state.reveals.full,
    noCode: state.prefs.noCode || /\b(?:no code|without (?:any )?code|hold off on (?:the )?code|(?:do not|don't) (?:show|give|write)(?: me)? (?:any )?code)\b/i.test((request.message ?? "").replaceAll("’", "'")),
    followUp: row.kind === "followup",
    lastMove:
      lastModel?.reply?.kind === "question"
        ? "ask"
        : (lastModel?.reply?.kind ?? null),
  };
  const diagnostics: Record<string, unknown> = {
    planWaitMs: runBegan - waitBegan,
    runnerMs,
    plan: planRow?.status ?? "missing",
    codeRun: !!evidence?.ran,
  };
  const priorHints = (history as TurnRow[])
    .filter(t => (t.reply?.kind === "hint" || t.evidence?.libraryStep === "probe") && (t.request?.version ?? 1) === state.version &&
      (t.request?.draft ?? "").trim() === ctx.draft.trim())
    .map(t => ({ tactic: t.evidence?.hintTactic as HintTactic | undefined, text: String(t.reply.text) }));
  const hintRequested = requestsHint(action, ctx.message, priorHints.length > 0);
  const concreteRequested = hintRequested && action === "ask" && requestsConcreteStep(ctx.message);
  const options = planHints(ctx, priorHints);
  const offeredHints = (hints: typeof options) => concreteRequested
    ? hints.filter(({ tactic }) => tactic === "prediction" || tactic === "contrast")
    : hints;
  // A prepared hint that names a real input or draft line stands on its own; why the model's reply
  // was not used stays in diagnostics. Only a general prompt carries a notice.
  const preparedHint = (hint: typeof options[number], notice: string, noCode = false): Outcome => ({
    status: "delivered", kind: action,
    reply: { ...note(hint.text, "hint"), basis: "prepared", ...(notice && !hint.grounded ? { notice } : {}) },
    evidence: { basis: "prepared", hintTactic: hint.tactic },
    apply: st => {
      if (noCode) st.prefs.noCode = true;
      addHelp(st, "hint", turnId);
    },
  });
  let attemptedHintRevision = false;
  const reviseRejectedHint = async (hintContext: TurnContext, reason: HintRepairReason, noCode = false): Promise<Outcome | null> => {
    if (attemptedHintRevision) return null;
    attemptedHintRevision = true;
    diagnostics.hintRevisionReason = reason;
    try {
      const text = await reviseHint(owner, hintContext, priorHints, reason);
      if (!text) return null;
      const revised = validateTutor({ move: "hint", text, verdict: "none" }, hintContext);
      if (!revised.ok) {
        diagnostics.hintRevisionValidation = revised.reasons;
        return null;
      }
      const review = await reviewHint(owner, hintContext, priorHints, revised.output.text);
      if (!review.accepted) {
        diagnostics.hintRevisionReview = review.reason;
        return null;
      }
      return {
        status: "delivered", kind: action,
        reply: { ...note(revised.output.text, "hint"), basis: "model" },
        evidence: { basis: "model", hintTactic: review.tactic },
        apply: st => {
          if (noCode) st.prefs.noCode = true;
          addHelp(st, "hint", turnId);
        },
      };
    } catch (error) {
      diagnostics.hintRevisionFailure = error instanceof AppError ? error.classification : "unavailable";
      return null;
    }
  };

  const lib =
    plan && check && planRow && evidence
      ? await matchLibrary(planRow.id, plan, check, evidence, request.draft)
      : null;
  if (lib) diagnostics.library = lib.entry.id;
  const sameDraft = (st: State) =>
    st.diagnosis?.entry === lib?.entry.id && st.diagnosis?.revision === s.revision;
  const openQuestion = (st: State, probed: boolean) => {
    if (!lib || (sameDraft(st) && (st.diagnosis!.probed || !probed))) return;
    st.diagnosis = {
      entry: lib.entry.id,
      status: "open",
      branch: null,
      probed,
      turnId,
      revision: s.revision,
      anchor: lib.anchor,
      at: now(),
    };
  };
  // A hint request on a draft that matches a library entry gets the entry's contrast first: two real
  // inputs with their results held back, so the learner's prediction can show which explanation fits.
  // A request that sets its own limit ("no code", "without examples") goes to the model instead.
  const qualified = /\b(no|without|don'?t|do not|avoid|skip)\b/i.test(request.message ?? "");
  const scopedHint = !!request.selection || (action === "hint" && !!(request.message ?? "").trim());
  if (lib && hintRequested && !qualified && !scopedHint && !state.prefs.noCode && !(sameDraft(state) && state.diagnosis!.probed)) {
    const shown = [lib.contrastId, lib.caseId]
      .map((cid) => cid && evidenceCase(plan!, check!, evidence!, cid))
      .filter((c): c is CaseView => !!c);
    return {
      diagnostics: { ...diagnostics, libraryStep: "probe" },
      outcome: {
        status: "delivered",
        kind: action,
        reply: {
          ...note(shown.length > 1 ? lib.entry.probe : SINGLE_PROBE, "predict"),
          cases: shown.map((c) => ({
            ...c,
            expected: null,
            returned: null,
            printed: null,
            error: null,
            outcome: "hidden" as const,
          })),
          basis: "prepared",
        },
        evidence: {
          basis: "prepared",
          library: lib.entry.id,
          libraryStep: "probe",
          contrast: lib.entry.contrast,
          hintTactic: "prediction",
        },
        apply: (st, earlier) => {
          addHelp(st, "counterexample", turnId);
          if (earlier) return;
          st.pending = {
            turnId,
            revision: s.revision,
            cases: shown,
            library: { entry: lib.entry.id, anchor: lib.anchor },
          };
          openQuestion(st, true);
        },
      },
    };
  }

  const settleAttempt = (st: State, a: Assessment | null, idea: string) => {
    if (a?.output === "failed") openQuestion(st, false);
    const attempt = st.attempts.find((x) => x.turnId === turnId);
    if (attempt && a)
      Object.assign(attempt, {
        output: a.output,
        passed: a.passed,
        total: a.total,
        verdict: a.verdict,
        constraints: a.constraints,
        idea,
        basis: a.basis,
      });
    else if (attempt && attempt.output === "pending")
      attempt.output = "not_run";
  };
  // A run of this draft that matched every checked input opens a new problem. A result that came
  // back after the draft changed says nothing about the draft now on screen.
  const runner = runnerOutcome(ctx);
  const passed = (st: State, earlier: boolean, accepted: boolean) => {
    if (earlier || !runner.passing) return;
    if (row.kind === "original") {
      st.practice = { turnId, revision: s.revision };
      if (st.followUp.status === "none") st.followUp = { status: "available", note: "" };
    }
    return accepted ? { solved: true } : undefined;
  };
  // When the model gives nothing usable, say only what running the code or the prepared plan supports.
  const fallback = (classification: string, retryAfter?: unknown): Outcome => {
    const why = failureNotice(classification, retryAfter);
    const only = evidenceOnly(ctx);
    if (only)
      return {
        status: "delivered",
        kind: "check",
        reply: {
          ...note(only.text, "assess"),
          cases: only.cases,
          assessment: only.assessment,
          basis: "evidence",
          // The run settles this reply by itself; why the model's prose was not used stays in
          // diagnostics unless it is something the learner can act on, such as a request limit.
          ...(classification === "invalid_output" ? {} : { notice: `${why} What is shown here comes only from running your code.` }),
        },
        evidence: { classification, basis: "evidence" },
        apply: (st, earlier) => {
          settleAttempt(st, only.assessment, "not_assessed");
          return passed(st, earlier, only.assessment.verdict === "solved");
        },
      };
    const untailored = !request.message?.trim() && !request.selection;
    if (action === "explain" && untailored && plan)
      return {
        status: "delivered",
        kind: "explain",
        reply: {
          ...note(plan.concept.explanation, "explain"),
          basis: "prepared",
          notice: `${why} This is the explanation prepared for the problem's central idea, not a reply to your wording.`,
        },
        evidence: { classification, basis: "prepared" },
        apply: (st) => addHelp(st, "explanation", turnId),
      };
    if (((action === "hint" && untailored) || hintRequested) && offeredHints(options)[0])
      return preparedHint(offeredHints(options)[0]!, `${why} Here is a practice prompt you can try.`);
    const configured = classification !== "configuration";
    return {
      status: configured ? "retryable" : "failed",
      classification,
      retryAfter: typeof retryAfter === "string" ? retryAfter : null,
      notice: configured
        ? `${why} Your question and your work are saved; nothing was counted as help.`
        : "The tutor model is not configured on this server, so it cannot answer. Your work is saved, and you can still run your code.",
    };
  };
  // A reply to the library's contrast is read against the real run. When the learner states the
  // values plainly the app reads them itself; otherwise the model copies them out (below).
  const probe = pending?.library ? libraryEntry(pending.library.entry) : null;
  const answered = probe && action === "ask" && !hintRequested ? pending!.cases[pending!.cases.length - 1] : undefined;
  const reading = (branch: Branch | null, claimed: string, usage?: unknown): Outcome => ({
    status: "delivered",
    kind: action,
    reply: {
      ...note(branch ? branchReply(probe!, branch, answered!, pending!.library!.anchor, claimed) : REVEAL_ONLY, "answer"),
      cases: pending!.cases,
      basis: "prepared",
    },
    evidence: {
      basis: "evidence",
      library: probe!.id,
      libraryStep: branch ? "reading" : "reveal",
      branch,
      move: "review_prediction",
      ...(usage ? { usage } : {}),
    },
    apply: (st, earlier) => {
      addHelp(st, "feedback", turnId);
      if (earlier || st.pending?.turnId !== pending!.turnId) return;
      st.pending = null;
      if (!branch) return;
      st.diagnosis = {
        entry: probe!.id,
        status: branch === "recognized" ? "recognized" : "supported",
        branch,
        probed: true,
        turnId,
        revision: s.revision,
        anchor: pending!.library!.anchor,
        at: now(),
      };
    },
  });
  if (answered) {
    const stated = statedValues(request.message ?? "", answered);
    const branch = stated && readPrediction(answered, stated.returned, stated.intended);
    if (stated && branch)
      return {
        diagnostics: { ...diagnostics, libraryStep: "reading", branch, readBy: "app" },
        outcome: reading(branch, stated.returned),
      };
  }
  // With too little verified evidence no verdict is possible, so a check reports what ran and
  // spends no model request on a judgement that would have to be withheld.
  const partial =
    action === "check" && plan?.language === "python" && (!ctx.dependable || !!evidence?.setupError)
      ? evidenceOnly(ctx, true)
      : null;
  if (partial)
    return {
      diagnostics: { ...diagnostics, partialVerdict: true },
      outcome: {
        status: "delivered",
        kind: "check",
        reply: {
          ...note(partial.text, "assess"),
          cases: partial.cases,
          assessment: partial.assessment,
          basis: "evidence",
        },
        evidence: { basis: "evidence", partialVerdict: true },
        apply: (st) => settleAttempt(st, partial.assessment, "not_assessed"),
      },
    };
  if (!aiAvailable())
    return { outcome: fallback("configuration"), diagnostics };

  const shownCases = (t: TurnRow) =>
    (t.reply?.cases ?? []).map((c: CaseView) => ({
      input: c.input,
      expected: c.expected,
      returned: c.returned,
      error: c.error,
    }));
  // A past observation can refine a requested hint only after the current
  // draft independently shows the same difficulty. Never cue transfer work.
  let recurringDecision: string | undefined;
  const target = state.target;
  if (row.kind === "original" && action === "hint" && !state.dispute &&
      target?.basis === "difficulty" && target.quote && request.draft.includes(target.quote) &&
      evidence?.failing.length && plan?.decisions.some((d) => d.id === target.decision)) {
    const prior = await pool.query(
      `SELECT 1 FROM tutor_sessions WHERE owner_id=$1 AND kind='original'
        AND state->>'planKey' <> $2 AND state->>'dispute' IS NULL
        AND state->'target'->>'basis'='difficulty'
        AND lower(state->'target'->>'name')=lower($3) LIMIT 1`,
      [owner, state.planKey, target.name],
    );
    if (prior.rows.length) recurringDecision = target.name;
  }
  const payload = {
    ...(action === "hint" || action === "ask" ? {
      hint_options: offeredHints(options), previous_hints: priorHints, specific_next_action_requested: concreteRequested,
    } : {}),
    ...(recurringDecision ? { previously_observed_decision: recurringDecision } : {}),
    assignment: row.problem_text,
    plan: plan
      ? {
          status: ctx.dependable ? "dependable" : "not_dependable",
          open_question:
            plan.ambiguity && !clarified(state)
              ? plan.ambiguity.question
              : null,
          summary: plan.summary,
          language: plan.language,
          stated_language: plan.stated_language,
          constraints: plan.constraints,
          concept: plan.concept,
          footholds: plan.footholds,
          decisions: plan.decisions,
          ...(action === "check" ? {
            alternatives: plan.alternatives,
            private_reference: plan.reference,
          } : {}),
        }
      : {
          status:
            planRow?.status === "failed" ? "preparation_failed" : "not_ready",
        },
    conversation: (history as TurnRow[])
      .filter((t) => action !== "check" || t.request?.draft === request.draft)
      .reverse()
      .map((t) => ({
        student: t.request?.message || t.request?.action,
        selection: t.request?.selection?.text ?? null,
        tutor: t.reply?.text ?? "",
        tutor_move: t.reply?.kind,
        cases_shown: shownCases(t),
        run_shown: t.reply?.run
          ? {
              input: t.reply.run.input,
              returned: t.reply.run.returned,
              printed: t.reply.run.printed,
              error: t.reply.run.error,
            }
          : null,
        steps_shown: (t.reply?.steps ?? []).map((st: StepView) => st.action),
        about_an_earlier_draft: t.request?.draft !== request.draft,
      })),
    disclosure: {
      steps_shown: state.reveals.steps,
      full_solution_shown: state.reveals.full,
      no_code_preference: state.prefs.noCode,
      help_given: [...new Set(state.help.map((h) => h.kind))],
    },
    evidence:
      evidence && plan && check
        ? evidenceForModel(plan, check, evidence)
        : null,
    pending_prediction: pending
      ? pending.cases.map((c) => ({
          input: c.input,
          expected: c.expected,
          actually_returned: c.returned,
          error: c.error,
        }))
      : null,
    independent_practice: row.kind === "followup",
    student: {
      request: action,
      message: request.message ?? "",
      selection: request.selection ?? null,
      draft: request.draft,
    },
  };
  let requestId: string | undefined;
  const modelBegan = Date.now();
  try {
    // A reply that fails validation is asked for once more with the exact reasons it was withheld.
    let result: Awaited<ReturnType<typeof requestStructured>>,
      valid: Extract<ReturnType<typeof validateTutor>, { ok: true }>,
      rejected: string[] | null = null;
    for (;;) {
      try {
        requestId = await reserveInference(owner, "tutor_turn");
      } catch (error) {
        if (!rejected) throw error;
        return { outcome: fallback("invalid_output"), diagnostics };
      }
      try {
        result = await requestStructured(
          TUTOR_PROMPT,
          rejected ? { ...payload, previous_reply_rejected: rejected } : payload,
          reviewModel(),
          undefined,
          tutorJsonSchema,
        );
      } catch (error) {
        // A reply that could not be read at all gets the same single retry as one that failed a check.
        if (rejected || hintRequested || !(error instanceof AppError) || error.classification !== "invalid_output") throw error;
        await failInference(requestId, error);
        requestId = undefined;
        rejected = rejectionAdvice(["schema"]);
        continue;
      }
      diagnostics.modelMs = Date.now() - modelBegan;
      diagnostics.model = result.model;
      const checked = validateTutor(result.output, ctx);
      if (checked.ok) {
        valid = checked;
        break;
      }
      // Only the names of the failed checks are kept; the rejected reply and student text are not.
      await failInference(
        requestId,
        new AppError(
          503,
          "Tutor reply rejected by validation.",
          "invalid_output",
          {
            validationCause: checked.reasons.join(","),
            validationPaths: checked.fields,
            model: result.model,
            usage: result.usage,
          },
        ),
      );
      requestId = undefined;
      diagnostics.validation = checked.reasons;
      if (!hintRequested && !rejected) {
        rejected = rejectionAdvice(checked.reasons, checked.fields);
        continue;
      }
      if (hintRequested) {
        const reasons = checked.reasons;
        const reason = reasons.includes("reference_disclosed") || reasons.includes("hint_restates_step")
          ? "reveals_decision" : reasons.includes("code_against_preference") ? "code_against_preference"
            : reasons.includes("prediction_without_failing_case") ? "no_verified_case" : "invalid_proposal";
        const revised = await reviseRejectedHint(ctx, reason);
        if (revised) return { diagnostics, outcome: revised };
        const prepared = offeredHints(options)[0] ?? options[0];
        if (prepared) return { diagnostics, outcome: preparedHint(prepared, "The tutor couldn't complete a tailored hint. This prepared prompt is a starting point.") };
      }
      return { outcome: fallback("invalid_output"), diagnostics };
    }
    await finishInference(requestId, result);
    requestId = undefined;
    const out = valid.output;
    if (answered) {
      const branch = readPrediction(answered, out.claim_returned, out.claim_intended);
      // When the model treats the message as a prediction but no stated value could be read, only
      // the real results are shown; its own wording about the bug is not.
      if (branch || out.move === "review_prediction") {
        diagnostics.libraryStep = branch ? "reading" : "reveal";
        diagnostics.branch = branch;
        return { diagnostics, outcome: reading(branch, out.claim_returned, result.usage) };
      }
    }
    let hintTactic: HintTactic | undefined;
    if (out.move === "hint" && excludesHint(ctx.message))
      return { diagnostics, outcome: fallback("invalid_output") };
    if (hintRequested || out.move === "hint") {
      // The model may pick a bounded question (one call) or write a more specific
      // hint. Only the latter needs an independent reading before disclosure.
      const hintContext = out.preference === "no_code" ? { ...ctx, noCode: true } : ctx;
      const allowedHints = hintContext === ctx ? options : planHints(hintContext, priorHints);
      const plainReply = out.verdict === "none" && !valid.assessment && !out.show_cases.length;
      const selectionId = /^use:\s*([a-z_ -]+?)[\s.]*$/i.exec(out.text.trim())?.[1]?.toLowerCase().replace(/[ -]+/g, "_");
      const matched = allowedHints.find(h => selectionId === h.tactic || out.text.trim() === h.text);
      const genericChoice = concreteRequested && matched && !offeredHints(allowedHints).includes(matched);
      const chosen = plainReply && out.move === "hint" && matched && !genericChoice ? matched : undefined;
      diagnostics.hintProposal = `${out.move}${plainReply ? "" : `:verdict=${out.verdict},cases=${out.show_cases.length}`}${selectionId ? `:use=${selectionId}` : ""}${matched ? ":matched" : ""}`;
      if (chosen) {
        // The model only picked among the prepared hints; the wording is the app's.
        return { diagnostics, outcome: preparedHint(chosen, "", out.preference === "no_code") };
      } else {
        let reason: HintRepairReason | undefined = genericChoice ? "too_vague" : "invalid_proposal";
        try {
          if (!genericChoice && plainReply && ["hint", "ask", "answer", "explain"].includes(out.move) && !out.text.startsWith("use:")) {
            const review = await reviewHint(owner, hintContext, priorHints, out.text);
            if (review.accepted) hintTactic = review.tactic;
            else reason = review.reason;
          }
        } catch (error) {
          diagnostics.hintReview = error instanceof AppError ? error.classification : "unavailable";
          reason = undefined;
        }
        if (!hintTactic) {
          // A selection that named no offered hint is not worth a revision request.
          const revised = reason && (matched || !out.text.startsWith("use:")) ? await reviseRejectedHint(hintContext, reason, out.preference === "no_code") : null;
          if (revised) return { diagnostics, outcome: revised };
          const replacement = offeredHints(allowedHints)[0] ?? allowedHints[0];
          if (!replacement) return { diagnostics, outcome: fallback("invalid_output") };
          return { diagnostics, outcome: preparedHint(replacement, "The tutor couldn't complete a tailored hint. This prepared prompt is a starting point.", out.preference === "no_code") };
        }
      }
      out.move = "hint";
      // The review applies only to the text. Never display unchecked secondary fields.
    }
    diagnostics.move = out.move;
    const common = (st: State) => {
      if (out.preference !== "none")
        st.prefs.noCode = out.preference === "no_code";
      if (out.decision && out.decision_basis === "difficulty" && out.quote) {
        st.target = {
          decision: out.decision,
          name: plan!.decisions.find((d) => d.id === out.decision)!.name,
          basis: "difficulty",
          quote: out.quote,
          turnId,
        };
      }
      if (out.move === "review_prediction" && pending && st.pending?.turnId === pending.turnId)
        st.pending = null;
    };
    if (out.move === "run") {
      const ran = await runAction({
        ...s,
        request: { ...request, input: out.run_input },
      });
      return {
        diagnostics: { ...diagnostics, ...ran.diagnostics },
        outcome:
          ran.outcome.status === "delivered"
            ? { ...ran.outcome, apply: common }
            : ran.outcome,
      };
    }
    const revealed = pending && out.move === "review_prediction" ? pending.cases : [];
    const reply: Reply = {
      kind: KIND_FOR[out.move]!,
      text: out.text,
      scope: hintTactic ? null : out.scope || null,
      quote: hintTactic ? null : out.quote || null,
      cases: [
        ...revealed,
        ...valid.cases.filter((c) => !revealed.some((r) => r.id === c.id)),
      ],
      run: null,
      steps: [],
      assessment: valid.assessment,
      basis: "model",
    };
    return {
      diagnostics,
      outcome: {
        status: "delivered",
        kind: action,
        reply,
        evidence: {
          basis: valid.assessment?.basis ?? "model",
          move: out.move,
          ...(hintTactic ? { hintTactic } : {}),
          decision: out.decision,
          idea: out.idea,
          usage: result.usage,
        },
        apply: (st, earlier) => {
          common(st);
          const help = HELP_FOR[out.move];
          if (help && !(out.move === "assess" && action === "check"))
            addHelp(st, help, turnId);
          if (out.move === "predict" && !earlier)
            st.pending = {
              turnId,
              revision: s.revision,
              cases: out.show_cases
                .map((cid) => evidenceCase(plan!, check!, evidence!, cid))
                .filter((c): c is CaseView => !!c),
            };
          settleAttempt(st, valid.assessment, out.idea);
          // The model can withhold acceptance for a stated requirement; it cannot hold back a new
          // problem once the run of this draft matched every checked input.
          if (action === "check" && valid.assessment?.constraints !== "not_met") passed(st, earlier, false);
          if (!valid.solved || earlier) return;
          if (row.kind === "original")
            st.followUp = { status: "available", note: "" };
          // Without a named decision the follow-up is general practice, not a claim about this learner.
          const d =
            out.decision_basis === "demonstrated"
              ? plan?.decisions.find((x) => x.id === out.decision)
              : undefined;
          if (!st.target && d) {
            st.target = {
              decision: d.id,
              name: d.name,
              basis: "demonstrated",
              quote: out.quote,
              turnId,
            };
          }
          return { solved: true };
        },
      },
    };
  } catch (error) {
    if (requestId) await failInference(requestId, error);
    const e =
      error instanceof AppError
        ? error
        : new AppError(503, "Tutor model unavailable.", "unknown");
    diagnostics.modelMs = Date.now() - modelBegan;
    if (hintRequested && e.classification === "invalid_output") {
      const revised = await reviseRejectedHint(ctx, "invalid_proposal");
      if (revised) return { diagnostics, outcome: revised };
    }
    return {
      outcome: fallback(e.classification, e.diagnostics.retryAfter),
      diagnostics,
    };
  }
}
function evidenceCase(
  plan: Plan,
  check: PlanCheck,
  evidence: Evidence,
  id: string,
): CaseView | null {
  const c = check.cases.find((x) => x.id === id),
    r = evidence.results.find((x) => x.id === id);
  if (!c || !r) return null;
  return {
    id,
    input: caseLabel(plan, c),
    expected: c.expected,
    returned: r.status === "ok" ? (r.returned ?? null) : null,
    printed: r.printed || null,
    error: r.error ? `${r.error.type}: ${r.error.message}` : null,
    outcome:
      r.status === "ok"
        ? r.match
          ? "match"
          : "mismatch"
        : r.status === "step_limit"
          ? "stopped"
          : "error",
  };
}

// The draft exactly as it was when a turn was sent, so a reply can be read against the code it was about.
export async function turnDraft(owner: string, id: string, turnId: string) {
  await ownSession(pool, owner, id);
  const { rows } = await pool.query(
    "SELECT request,revision FROM tutor_turns WHERE session_id=$1 AND id=$2",
    [id, turnId],
  );
  if (!rows[0] || typeof rows[0].request?.draft !== "string")
    throw new AppError(404, "That earlier draft was not kept.");
  return {
    turnId,
    revision: rows[0].revision as number,
    draft: rows[0].request.draft as string,
  };
}

export async function startFollowUp(owner: string, sessionId: string) {
  const from = await ownSession(pool, owner, sessionId);
  const parent =
    from.kind === "followup" && from.parent_id
      ? await ownSession(pool, owner, from.parent_id)
      : from;
  const pstate = upgrade(parent);
  if (parent.stage !== "solved" && !pstate.practice)
    throw new AppError(
      409,
      "Finish the original problem before starting a new one.",
    );
  if (from.kind === "followup" && upgrade(from).attempts.length === 0)
    return view(pool, owner, from.id);
  const lock = await pool.connect();
  try {
    const { rows: got } = await lock.query(
      "SELECT pg_try_advisory_lock(hashtext($1)) locked",
      [`tutor-follow:${parent.id}`],
    );
    if (!got[0].locked)
      throw new AppError(
        409,
        "A new problem is already being prepared.",
        "reply_pending",
      );
    const children: Row[] = (
      await pool.query(
        "SELECT * FROM tutor_sessions WHERE parent_id=$1 AND owner_id=$2 ORDER BY attempt DESC",
        [parent.id, owner],
      )
    ).rows;
    const open = children.find(
      (c) => upgrade(c).attempts.length === 0 && c.stage !== "solved",
    );
    if (open) return view(pool, owner, open.id);
    const unavailable = async (why: string) => {
      await transaction(async (client) => {
        const current = await ownSession(client, owner, parent.id, true);
        await saveState(client, current, {
          state: {
            ...upgrade(current),
            followUp: {
              status: "unavailable",
              note: `A checked new problem is not available right now. ${why}`,
            },
          },
        });
      });
      return view(pool, owner, sessionId);
    };
    const planRow = await getPlan(owner, pstate.planKey);
    const plan = planRow?.status === "ready" ? planRow.plan : null;
    if (!plan)
      return unavailable("The tutor has no plan for the original problem.");
    if (!aiAvailable())
      return unavailable("It needs the tutor model, which is not configured.");
    // The target comes from what this learner's work supported. Without that, the new problem is
    // general practice on the task's first decision and is recorded as such.
    const supported =
      pstate.diagnosis?.status === "supported" && !pstate.dispute
        ? libraryEntry(pstate.diagnosis.entry)
        : null;
    const named = pstate.dispute
      ? undefined
      : plan.decisions.find((d) => d.id === pstate.target?.decision);
    const decision = supported
      ? { id: supported.id, name: supported.name, description: supported.transfer.keep }
      : (named ?? plan.decisions[0]!);
    const basis = supported ? "supported" : named ? pstate.target!.basis : "general";
    type Proposal = ReturnType<typeof followSchema.parse>;
    let accepted: { variant: Proposal; check: PlanCheck } | null = null,
      proposal: { data: Proposal; check: PlanCheck } | null = null,
      defects: string[] = [],
      failedExamples: { args: string; expected: string; note: string }[] = [],
      shortcutResults: ShortcutResult[] = [],
      formatErrors: string[] = [],
      failure = "";
    // Up to 3 generation attempts (plus 1 bonus retry if an output-schema hiccup consumed a turn).
    // Statement-sound proposals with bad cases/shortcuts are repaired via FOLLOW_REPAIR_PROMPT;
    // reskins or broken statements regenerate a new problem from scratch via FOLLOW_PROMPT.
    const RETRYABLE_FORMAT = ["invalid_output", "incomplete_output", "token_truncation"];
    let repairedOriginalReuse = false;
    let maxAttempts = 3;
    let schemaBonusUsed = false;
    for (let attempt = 0; attempt < maxAttempts && !accepted; attempt++) {
      let requestId: string | undefined;
      // Only repair original_solution_still_works in place once when cases were too sparse to separate it;
      // if a full set of cases still passes the original solution, the statement itself is a reskin and needs FOLLOW_PROMPT.
      const canRepairOriginalReuse =
        !defects.includes("original_solution_still_works") ||
        (defects.includes("too_few_checked_cases") && !repairedOriginalReuse);
      const repairing =
        proposal &&
        defects.length > 0 &&
        canRepairOriginalReuse &&
        defects.every((d) => REPAIRABLE_DEFECTS.includes(d))
          ? proposal
          : null;
      try {
        requestId = attempt
          ? await reserveInferenceWithin(owner, "tutor_followup", 60_000)
          : await reserveInference(owner, "tutor_followup");
        let raw: unknown;
        let validationPaths: string[] = [];
        const result = repairing
          ? await requestStructured(
              FOLLOW_REPAIR_PROMPT,
              {
                prompt: repairing.data.variant.prompt,
                target_decision: {
                  name: decision.name,
                  description: decision.description,
                },
                ...(defects.includes("original_solution_still_works") ? { original_problem: parent.problem_text } : {}),
                defects: defects.map((d) => DEFECT_ADVICE[d] ?? d),
                shortcut: repairing.data.variant.shortcut,
                shortcut_code: repairing.data.variant.shortcut_code,
                shortcut_results: shortcutResults,
                ...(formatErrors.length ? { previous_format_errors: formatErrors } : {}),
                ...checkReport(repairing.data.plan, repairing.check),
              },
              reviewModel(),
              undefined,
              followRepairJsonSchema,
              6000,
            )
          : await requestStructured(
          FOLLOW_PROMPT,
          {
            original_problem: parent.problem_text,
            target_decision: {
              name: decision.name,
              description: decision.description,
            },
            why_this_decision:
              basis === "supported"
                ? "the student's own prediction about their code showed trouble with it"
                : basis === "difficulty"
                  ? "the tutor read the student's work as showing trouble with it (unconfirmed)"
                  : basis === "demonstrated"
                    ? "the student used it in their solution"
                    : "general practice; nothing specific was observed about this student",
            ...(supported ? { transfer_spec: supported.transfer } : {}),
            original_entry: plan.entry,
            original_solution_outline: plan.steps.map((st) => st.action),
            titles_already_used: children.map((c) =>
              upgrade(c).versions[0]!.text.slice(0, 80),
            ),
            rejected_because: defects.map((d) => DEFECT_ADVICE[d] ?? d),
            previous_case_conflicts: failedExamples,
            previous_shortcut_results: shortcutResults,
            ...(formatErrors.length ? { previous_format_errors: formatErrors } : {}),
            ...(proposal ? { previous_proposal: { title: proposal.data.variant.title, prompt: proposal.data.variant.prompt, entry: proposal.data.plan.entry } } : {}),
          },
          reviewModel(),
          undefined,
          followJsonSchema,
          7000,
        );
        if (repairing) {
          const repair = followRepairSchema.safeParse(result.output);
          if (repair.success) {
            raw = {
              variant: {
                ...repairing.data.variant,
                shortcut_code: repair.data.shortcut_code?.trim() || repairing.data.variant.shortcut_code,
              },
              plan: applyRepair(repairing.data.plan, repairing.check, repair.data),
            };
          } else {
            raw = null;
            validationPaths = followIssuePaths(repair.error);
          }
        } else {
          raw = result.output;
        }
        const parsed = followSchema.safeParse(raw);
        if (!parsed.success) {
          if (!validationPaths.length) validationPaths = followIssuePaths(parsed.error);
          // Preserve the last readable proposal and exact checker feedback across malformed retries.
          formatErrors = validationPaths.length ? validationPaths : ["schema:invalid_format"];
          if (!proposal) defects = ["schema"];
          if (!schemaBonusUsed) {
            schemaBonusUsed = true;
            maxAttempts = 4;
          }
          await failInference(
            requestId,
            new AppError(
              503,
              "Follow-up proposal rejected.",
              "invalid_output",
              {
                validationCause: "schema",
                validationPaths: formatErrors,
                model: result.model,
                usage: result.usage,
              },
            ),
          );
          failure =
            "The proposed problem did not pass its checks, so it was not shown.";
          continue;
        }
        const checked = await variantDefects(
          parsed.data,
          { text: parent.problem_text, plan },
          decision,
        );
        if (repairing && checked.defects.includes("original_solution_still_works")) {
          repairedOriginalReuse = true;
        }
        formatErrors = [];
        defects = checked.defects;
        proposal = checked.check ? { data: parsed.data, check: checked.check } : proposal;
        shortcutResults = checked.shortcut;
        failedExamples = (checked.check?.cases ?? []).filter((c) => c.status === "conflict")
          .slice(0, 3).map(({ args, expected, note }) => ({ args, expected, note }));
        if (checked.defects.length || !checked.check) {
          await failInference(
            requestId,
            new AppError(
              503,
              "Follow-up proposal rejected.",
              "invalid_output",
              {
                validationCause: checked.defects.join(","),
                model: result.model,
                usage: result.usage,
              },
            ),
          );
          failure =
            "The proposed problem did not pass its checks, so it was not shown.";
        } else {
          await finishInference(requestId, result);
          accepted = { variant: parsed.data, check: checked.check };
        }
      } catch (error) {
        if (requestId) await failInference(requestId, error);
        const e =
          error instanceof AppError
            ? error
            : new AppError(503, "Follow-up unavailable.", "unknown");
        failure = failureNotice(e.classification, e.diagnostics.retryAfter);
        if (RETRYABLE_FORMAT.includes(e.classification) && attempt < maxAttempts - 1) {
          formatErrors = [`${e.classification}: return only complete, valid JSON matching the required fields.`];
          if (!proposal) defects = ["schema"];
          if (!schemaBonusUsed) {
            schemaBonusUsed = true;
            maxAttempts = 4;
          }
          continue;
        }
        break;
      }
    }
    logger.info(
      {
        stage: "tutor_followup",
        outcome: accepted ? "accepted" : "rejected",
        defects,
      },
      "follow-up proposal checked",
    );
    if (!accepted) return unavailable(failure);
    const { variant, plan: childPlan } = accepted.variant;
    const childId = await transaction(async (client) => {
      const key = planKey(variant.prompt);
      await client.query(
        `INSERT INTO tutor_plans(id,owner_id,key,status,job,plan,checks,model,completed_at) VALUES($1,$2,$3,'ready',$4,$5,$6,$7,now())
        ON CONFLICT (owner_id,key) DO UPDATE SET status='ready',plan=$5,checks=$6,failure=NULL,completed_at=now()`,
        [
          randomUUID(),
          owner,
          key,
          randomUUID(),
          JSON.stringify(childPlan),
          JSON.stringify(accepted!.check),
          reviewModel(),
        ],
      );
      const state = fresh(variant.prompt);
      state.prior.parentSteps =
        pstate.reveals.steps + (pstate.legacy?.stepsShown ?? 0);
      state.basis = {
        target: decision.id,
        targetName: decision.name,
        basis,
        same: variant.same,
        changed: variant.changed,
        shortcut: variant.shortcut,
      };
      const newId = randomUUID();
      await client.query(
        `INSERT INTO tutor_sessions(id,owner_id,parent_id,kind,variant_id,attempt,mode,problem_text,state) VALUES($1,$2,$3,'followup',$4,$5,'try',$6,$7)`,
        [
          newId,
          owner,
          parent.id,
          `generated-${randomUUID()}`,
          children.length + 1,
          variant.prompt,
          JSON.stringify(state),
        ],
      );
      const current = await ownSession(client, owner, parent.id, true);
      await saveState(client, current, {
        state: {
          ...upgrade(current),
          followUp: { status: "available", note: "" },
        },
      });
      return newId;
    });
    prewarmRunner();
    return view(pool, owner, childId);
  } finally {
    await lock.query("SELECT pg_advisory_unlock(hashtext($1))", [
      `tutor-follow:${parent.id}`,
    ]);
    lock.release();
  }
}

const HELP_LABEL: Record<string, string> = {
  scoped_answer: "a direct answer to a narrow question",
  explanation: "an explanation of a term or idea",
  hint: "a hint",
  step: "a worked step",
  step_outline: "a worked step described without its code",
  step_reason: "the reason for a worked step",
  full_solution: "the full worked solution",
  counterexample: "a test input chosen by the tutor",
  feedback: "feedback on an attempt",
  scoped_check: "a narrow check of one line or calculation",
  concept: "a concept explanation",
  trace: "a traced example",
};
const helpList = (kinds: string[]) =>
  [...new Set(kinds)]
    .filter((k) => HELP_LABEL[k] && k !== "feedback")
    .map((k) => HELP_LABEL[k]!);
function attemptPhrase(a: AttemptRecord) {
  if (a.output === "pending" || a.basis === "none")
    return "was saved, but it could not be evaluated at the time";
  const ran = a.basis === "executed" && a.total > 0;
  const outputs = ran
    ? a.passed === a.total
      ? `matched all ${a.total} checked inputs`
      : `matched ${a.passed} of ${a.total} checked inputs`
    : "was read by the tutor without running code";
  const limit =
    a.constraints === "not_met"
      ? "; a stated limit was not met"
      : a.constraints === "met"
        ? "; the stated limits were judged met"
        : "";
  return `${outputs}${limit}`;
}

type Observation = {
  kind: "unconfirmed" | "observed" | "recognized" | "general" | "alternative" | "unaided" | "disputed";
  text: string;
  turnId: string | null;
};
function observe(
  row: Row,
  state: State,
  hideTarget: boolean,
): {
  statement: string | null;
  notes: string[];
  firstAttempt: {
    at: string;
    unaided: boolean;
    result: string;
    turnId: string;
  } | null;
  observations: Observation[];
} {
  const notes: string[] = [],
    observations: Observation[] = [],
    first = state.attempts[0] ?? null;
  const entry = libraryEntry(state.diagnosis?.entry);
  if (entry && state.diagnosis && !hideTarget) {
    const d = state.diagnosis;
    observations.push(
      state.dispute
        ? {
            kind: "disputed",
            turnId: d.turnId,
            text: `A reading about "${entry.name}" was recorded here. You disagreed, so it is not used to choose later practice.`,
          }
        : d.status === "open"
          ? {
              kind: "unconfirmed",
              turnId: d.turnId,
              text: `A check failed in a way that can come from "${entry.name}". ${d.probed ? "You were asked to predict two results and the draft changed or no prediction came, so" : "Nothing asked you about it, so"} this is an open question, not a finding.`,
            }
          : d.status === "recognized"
            ? {
                kind: "recognized",
                turnId: d.turnId,
                text: "You predicted what your code returned and named the right answer yourself. The mismatch was yours to find; no difficulty is recorded.",
              }
            : {
                kind: "observed",
                turnId: d.turnId,
                text:
                  d.branch === "mechanism"
                    ? `Your prediction of what your code returns differed from what it returned when run. On this attempt that supports difficulty with "${entry.name}".`
                    : `You predicted what your code returns and gave that as the right answer, where the task asks for something else. On this attempt that supports difficulty with "${entry.name}".`,
              },
    );
  }
  if (state.legacy) {
    const help = helpList(state.legacy.help);
    notes.push(
      "Recorded by an earlier version of this app; details from then are limited.",
    );
    return {
      statement: state.legacy.solved
        ? `Completed${help.length ? ` after ${help.join(", ")}` : ""}`
        : state.legacy.attempts
          ? "Attempted, not completed"
          : null,
      notes,
      firstAttempt: null,
      observations: [],
    };
  }
  if (state.prior.earlierAttempts > 0)
    notes.push(
      "This problem had been opened before, so this is a repeat and not a fresh first attempt.",
    );
  if (state.prior.solutionSeen)
    notes.push("The worked solution for this problem had already been opened.");
  if (state.dispute)
    notes.push(
      `You disagreed with this record: "${state.dispute.note}" ${state.dispute.recheck}`,
    );
  if (!first)
    return {
      statement:
        row.kind === "followup"
          ? "Opened; no attempt was submitted, so there is nothing to conclude"
          : null,
      notes,
      firstAttempt: null,
      observations,
    };
  const before = helpList(first.helpBefore),
    unaided = before.length === 0;
  const firstAttempt = {
    at: first.at,
    unaided,
    result: attemptPhrase(first),
    turnId: first.turnId,
  };
  const where =
    row.kind === "followup"
      ? state.prior.earlierAttempts > 0
        ? "on a repeated problem"
        : "on a new problem"
      : "on this problem";
  let statement = `First attempt ${where}, ${unaided ? "before any help from this app" : `after ${before.join(", ")}`}: it ${firstAttempt.result}`;
  const target =
    row.kind === "followup" ? state.basis?.targetName : state.target?.name;
  if (target && !hideTarget) {
    if (row.kind === "followup") {
      statement +=
        first.idea === "bypassed"
          ? `. It reached the answer by a route that does not call for "${target}", so nothing is concluded about that`
          : first.idea === "shown"
            ? `. The tutor read it as making this decision on its own: "${target}"`
            : first.idea === "not_shown"
              ? `. The tutor read it as not yet making this decision: "${target}"`
              : "";
    } else if (state.target?.basis === "difficulty" && !state.dispute && !entry)
      observations.push({
        kind: "unconfirmed",
        turnId: state.target.turnId,
        text: `The tutor model read your work as showing difficulty with "${target}"${state.target.quote ? `, from this part: "${state.target.quote}"` : ""}. Nothing you ran or said confirmed it; it is the model's reading of one attempt.`,
      });
  }
  if (row.kind === "followup" && state.basis && !hideTarget)
    observations.push({
      kind: "general",
      turnId: null,
      text:
        state.basis.basis === "general"
          ? "This new problem was general practice. It was not chosen from anything observed in your work."
          : state.basis.basis === "supported"
            ? `This new problem was chosen because your own prediction on the earlier problem supported difficulty with "${state.basis.targetName}".`
            : state.basis.basis === "difficulty"
              ? `This new problem was chosen from the tutor model's unconfirmed reading of the earlier problem ("${state.basis.targetName}").`
              : `This new problem was chosen to practise a decision you used on the earlier problem ("${state.basis.targetName}").`,
    });
  if (first.idea === "bypassed")
    observations.push({
      kind: "alternative",
      turnId: first.turnId,
      text: "Your first attempt was correct by a different valid route from the one the practice was built around.",
    });
  if (unaided && first.output === "passed")
    observations.push({
      kind: "unaided",
      turnId: first.turnId,
      text: "Your first check matched every checked input before this app showed any help.",
    });
  const later = helpList(state.help.map((h) => h.kind)).filter(
    (h) => !before.includes(h),
  );
  if (later.length)
    notes.push(`Help shown after the first attempt: ${later.join("; ")}.`);
  if (row.stage === "solved" && first.verdict !== "solved")
    notes.push(
      `Reached an accepted solution later, on attempt ${state.attempts.findIndex((a) => a.verdict === "solved") + 1 || state.attempts.length}. The first attempt above is kept as it was.`,
    );
  if (first.basis !== "executed" && first.basis !== "none")
    notes.push(
      "Assessed by the tutor model's reading, not by running code or by a person.",
    );
  return { statement, notes, firstAttempt, observations };
}

export async function learningRecord(owner: string) {
  const sessions: Row[] = (
    await pool.query(
      "SELECT * FROM tutor_sessions WHERE owner_id=$1 ORDER BY created_at DESC, id",
      [owner],
    )
  ).rows;
  const states = new Map(sessions.map((s) => [s.id, upgrade(s)]));
  // Anti-cueing invariant: while any follow-up has 0 checked attempts, mark both parent and child
  // `withheld: true` and suppress `decision` so learners cannot read what concept is being tested early.
  const cueing = new Set(
    sessions
      .filter(
        (s) => s.kind === "followup" && states.get(s.id)!.attempts.length === 0,
      )
      .map((s) => s.parent_id),
  );
  const titles = new Map<string, string>();
  for (const s of sessions)
    titles.set(
      s.id,
      (await getPlan(owner, states.get(s.id)!.planKey))?.plan?.title ??
        (s.kind === "followup"
          ? "A new problem"
          : s.problem_text.split("\n")[0]!.slice(0, 80)),
    );
  const entries = sessions.map((row) => {
    const state = states.get(row.id)!;
    const hide =
      cueing.has(row.id) ||
      (row.kind === "followup" && state.attempts.length === 0);
    const { statement, notes, firstAttempt, observations } = observe(row, state, hide);
    return {
      sessionId: row.id,
      kind: row.kind,
      parentSessionId: row.parent_id ?? null,
      task: titles.get(row.id)!,
      attempt: row.attempt,
      startedAt: new Date(row.created_at).toISOString(),
      status:
        row.stage === "solved"
          ? ("completed" as const)
          : ("in_progress" as const),
      updatedAt: new Date(row.updated_at).toISOString(),
      help: helpList(
        state.legacy ? state.legacy.help : state.help.map((h) => h.kind),
      ),
      firstAttempt,
      observation: statement,
      observations,
      notes:
        hide && row.kind === "original"
          ? [
              ...notes,
              "One detail is held back until the first attempt on your current new problem is in.",
            ]
          : notes,
      withheld: hide,
      disputed: !!state.dispute,
      attempts: state.attempts.length,
      decision: hide
        ? null
        : row.kind === "followup"
          ? state.basis?.targetName?.trim() || null
          : state.target?.name?.trim() || null,
    };
  });
  const patterns: { statement: string; sessionIds: string[] }[] = [];
  // A transfer task shares its parent's decision name. Only show it after
  // the first attempt, and never carry a disputed interpretation forward.
  const skills = new Map<string, { name: string; byProblem: Map<string, string> }>();
  for (const row of sessions) {
    const state = states.get(row.id)!;
    const first = state.attempts[0];
    if (!first || state.legacy || state.dispute || cueing.has(row.id) || state.prior.earlierAttempts) continue;
    if (row.parent_id && states.get(row.parent_id)?.dispute) continue;
    const name = row.kind === "followup"
      ? (first.idea === "shown" || first.idea === "not_shown" ? state.basis?.targetName : null)
      : state.target?.name;
    if (!name?.trim()) continue;
    const key = name.trim().toLowerCase();
    const group = skills.get(key) ?? { name: name.trim(), byProblem: new Map<string, string>() };
    group.byProblem.set(state.planKey, row.id);
    skills.set(key, group);
  }
  for (const { name, byProblem } of skills.values()) {
    if (byProblem.size >= 2) patterns.push({ statement: name, sessionIds: [...byProblem.values()].reverse() });
  }
  const comparable = sessions.filter(
    (s) => !states.get(s.id)!.legacy && !states.get(s.id)!.dispute && !cueing.has(s.id) && states.get(s.id)!.attempts.length > 0,
  );
  const stepFirst = comparable.filter((s) =>
    states
      .get(s.id)!
      .attempts[0]!.helpBefore.some(
        (h) => h === "step" || h === "full_solution",
      ),
  );
  const unaided = comparable.filter(
    (s) =>
      states.get(s.id)!.attempts[0]!.helpBefore.length === 0 &&
      states.get(s.id)!.attempts[0]!.output === "passed",
  );
  if (stepFirst.length >= 3)
    patterns.push({
      statement: `On ${stepFirst.length} of ${comparable.length} problems with a checked attempt, a worked step was shown before the first check.`,
      sessionIds: stepFirst.map((s) => s.id),
    });
  if (unaided.length >= 3)
    patterns.push({
      statement: `On ${unaided.length} of ${comparable.length} problems with a checked attempt, the first check matched every checked input before any help.`,
      sessionIds: unaided.map((s) => s.id),
    });
  return {
    entries,
    patterns,
    note: 'These are observations from particular attempts, not grades or labels. "Before any help" refers only to help shown by this app; help from elsewhere is unknown. One attempt on one problem says little by itself.',
  };
}

// Learners can contest any recorded observation: re-runs the saved draft in Pyodide and, if all
// verified cases + time bounds pass on the saved revision, withdraws an earlier "not yet" judgement.
export async function disputeRecord(owner: string, id: string, text: string) {
  const row = await ownSession(pool, owner, id);
  const state = upgrade(row);
  const planRow = await getPlan(owner, state.planKey);
  let recheck = "It could not be rechecked automatically.";
  if (
    planRow?.status === "ready" &&
    planRow.plan &&
    planRow.checks &&
    row.draft.trim()
  ) {
    const e = await gatherEvidence(
      planRow.id,
      planRow.plan,
      planRow.checks,
      row.draft,
    );
    if (e.ran) {
      const limit = timeBound(planRow.plan);
      const agrees = e.passed === e.total && e.growthVerdict !== "over";
      recheck =
        `Rechecked on ${now().slice(0, 10)}: your saved work matched ${e.passed} of ${e.total} checked inputs${limit ? (e.growthVerdict === "over" ? " and exceeded the stated time limit when measured" : e.growthVerdict === "within" ? " and stayed within the stated time limit when measured" : "") : ""}.` +
        (agrees && row.stage !== "solved"
          ? ' That does not support the earlier "not yet"; the earlier judgement is withdrawn.'
          : "");
      if (agrees && row.stage !== "solved")
        for (const a of state.attempts)
          if (a.revision === row.revision && a.verdict === "not_yet")
            a.verdict = "none";
    }
  }
  await transaction(async (client) => {
    const current = await ownSession(client, owner, id, true);
    await saveState(client, current, {
      state: {
        ...upgrade(current),
        attempts: state.attempts,
        dispute: { note: text.trim().slice(0, 500), at: now(), recheck },
      },
    });
  });
  return learningRecord(owner);
}
