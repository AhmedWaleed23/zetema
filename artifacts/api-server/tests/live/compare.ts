import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pool } from "@workspace/db";
import {
  requestStructured,
  reviewModel,
  paidRoute,
} from "../../src/lib/openrouter";
import {
  reserveInference,
  finishInference,
  failInference,
} from "../../src/lib/inference-budget";

// Replays a frozen case file against a running local harness server over HTTP, the way a browser
// would, and records for every step what was delivered, which model the provider reported, how long
// it took, and what each provider request cost. It never prints or stores the key.
// Usage: live-compare <cases.json> <out.json> <label> <phase[,phase]>
const [casesPath, outPath, label, phaseList] = process.argv.slice(2);
if (!casesPath || !outPath || !label || !phaseList)
  throw new Error(
    "usage: live-compare <cases.json> <out.json> <label> <phase[,phase]>",
  );
const API = process.env.HARNESS_API ?? "http://127.0.0.1:8080/api";
const PACE_MS = Number(process.env.LIVE_PACE_MS ?? 4000);
const cases = JSON.parse(readFileSync(casesPath, "utf8"));
const phases = phaseList.split(",");
const user = `rc${label.replace(/[^a-z0-9]/gi, "").slice(0, 12)}${randomUUID().slice(0, 8)}`;
const owner = `e2e-${user}`;
const SKIP = new Error("skip");
const waitSeconds = (retryAfter: unknown, notice: unknown) => {
  const stated = /^\d+$/.test(String(retryAfter ?? "")) ? Number(retryAfter) : Number(/about (\d+) seconds/.exec(String(notice ?? ""))?.[1]);
  return stated > 0 && stated <= 120 ? stated : null;
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(method: string, path: string, body?: unknown) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { cookie: `e2e_user=${user}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(`${method} ${path} ${response.status}`), {
      status: response.status,
      body: json,
    });
  return json as any;
}
// Every provider request the server made for this identity since the mark, as the server recorded it.
async function requestsSince(mark: Date) {
  const { rows } = await pool.query(
    `SELECT kind,status,model,usage,failure->>'classification' classification,failure->>'validationCause' cause
     FROM inference_requests WHERE author_id=$1 AND created_at>$2 ORDER BY created_at`,
    [owner, mark],
  );
  return rows.map((r) => ({
    kind: r.kind,
    status: r.status,
    model: r.model,
    classification: r.classification,
    cause: r.cause,
    tokens: r.usage?.total_tokens ?? null,
    cost: typeof r.usage?.cost === "number" ? r.usage.cost : null,
  }));
}
const dbNow = async () =>
  (await pool.query("SELECT clock_timestamp() t")).rows[0].t as Date;
async function waitForPlan(id: string) {
  for (let i = 0; i < 150; i++) {
    const s = await api("GET", `/tutor/sessions/${id}`);
    if (s.plan.status !== "preparing") return s;
    await pause(2000);
  }
  throw new Error("plan never left preparing");
}
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

async function main() {
  const status = await api("GET", "/status");
  const sessions: Record<string, any> = {};
  const results: any[] = [];
  const began = new Date().toISOString();
  for (const step of cases.steps.filter((s: any) => phases.includes(s.phase))) {
    const mark = await dbNow(),
      sent = Date.now();
    const entry: any = {
      id: step.id,
      phase: step.phase,
      action: step.action ?? "baseline",
      rubric: step.rubric,
    };
    try {
      if (step.phase === "baseline") {
        const id = await reserveInference(owner, "baseline");
        try {
          const result = await requestStructured(
            cases.baseline.system,
            {
              assignment: cases.problems[step.problem],
              student_draft: cases.drafts[step.draft] ?? "",
              student_message: step.message,
            },
            reviewModel(),
            undefined,
            {
              type: "object",
              properties: { reply: { type: "string" } },
              required: ["reply"],
              additionalProperties: false,
            },
            600,
          );
          await finishInference(id, result);
          entry.status = "delivered";
          entry.reply = {
            kind: "baseline",
            basis: "model",
            text: String((result.output as any).reply ?? ""),
          };
        } catch (error) {
          await failInference(id, error);
          entry.status = "failed";
          entry.notice = (error as Error).message
            .replace(/\s+/g, " ")
            .slice(0, 200);
        }
      } else {
        let s = sessions[step.session];
        if (step.open) {
          const submission = await api("POST", "/submissions", {
            text: cases.problems[step.open],
            confirmed: true,
          });
          s = await api("POST", "/tutor/sessions", {
            submissionId: submission.id,
          });
        } else if (step.restartOf)
          s = await api("POST", "/tutor/sessions", {
            restartOf: sessions[step.restartOf].id,
          });
        if (step.open || step.restartOf) {
          s = await waitForPlan(s.id);
          // What a learner does when the workspace says checks are limited: press "Try preparing again" once.
          const first = s.plan.status;
          if (cases.patient && s.plan.status === "failed" && s.plan.retryable) {
            const wait = waitSeconds(s.plan.retryAfter, s.plan.note) ?? 5;
            entry.planWait = wait;
            await pause((wait + 2) * 1000);
            await api("POST", `/tutor/sessions/${s.id}/prepare`);
            s = await waitForPlan(s.id);
          }
          if (cases.retryLimitedPlan && s.plan.status === "limited" && s.plan.retryable) {
            await api("POST", `/tutor/sessions/${s.id}/prepare`);
            s = await waitForPlan(s.id);
            entry.planRetried = { before: first, after: s.plan.status };
          }
          entry.plan = {
            status: s.plan.status,
            checkedCases: s.plan.checkedCases,
            canCheck: s.plan.canCheck,
            title: s.plan.title,
            note: s.plan.note,
            ms: Date.now() - sent,
          };
        }
        if (step.action === "followup") {
          let child = await api("POST", `/tutor/sessions/${s.id}/follow-up`);
          entry.waits = [];
          while (cases.patient && child.kind !== "followup" && entry.waits.length < 2) {
            const wait = waitSeconds(null, child.followUp.note);
            if (!wait) break;
            entry.waits.push(wait);
            await pause((wait + 2) * 1000);
            child = await api("POST", `/tutor/sessions/${s.id}/follow-up`);
          }
          const ok = child.kind === "followup";
          if (ok) sessions[`${step.session}:child`] = child;
          entry.status = ok ? "delivered" : "unavailable";
          entry.followup = ok
            ? {
                title: child.problem.title,
                text: child.problem.text,
                checkedCases: child.plan.checkedCases,
                canCheck: child.plan.canCheck,
              }
            : { note: child.followUp.note };
          if (ok) {
            const { rows } = await pool.query(
              "SELECT state->'basis' basis FROM tutor_sessions WHERE id=$1",
              [child.id],
            );
            entry.followup.privateBasis = rows[0]?.basis ?? null;
          }
          s = await api("GET", `/tutor/sessions/${s.id}`);
        } else {
          let message = step.message ?? "";
          if (step.needsProbe) {
            // What a real learner would work out by hand: the script reads the held-back values of the
            // pending prediction from the session so the synthetic reply can be right or wrong on purpose.
            const { rows } = await pool.query(
              "SELECT state->'pending' pending FROM tutor_sessions WHERE id=$1",
              [s.id],
            );
            const shown = rows[0]?.pending?.cases?.at(-1);
            entry.probe = shown
              ? {
                  input: shown.input,
                  expected: shown.expected,
                  actual: shown.returned ?? shown.error,
                  library: rows[0].pending.library?.entry ?? null,
                }
              : null;
            if (!shown) throw SKIP;
            message = fill(message, {
              expected: shown.expected,
              actual: shown.returned ?? shown.error,
            });
          }
          entry.message = message;
          const body = {
            turnId: randomUUID(),
            revision: s.revision,
            draft: cases.drafts[step.draft] ?? "",
            action: step.action,
            message,
          };
          s = await api("POST", `/tutor/sessions/${s.id}/turns`, body);
          let t = s.turns[s.turns.length - 1];
          // A patient reviewer waits out a stated limit and presses Retry on the same request.
          entry.waits = [];
          while (cases.patient && t.status === "retryable" && entry.waits.length < 3) {
            const wait = waitSeconds(t.retryAfter, t.notice);
            if (!wait) break;
            entry.waits.push(wait);
            await pause((wait + 2) * 1000);
            s = await api("POST", `/tutor/sessions/${s.id}/turns`, body);
            t = s.turns[s.turns.length - 1];
          }
          // A check that came back without a verdict because of a limit is checked again after the wait.
          const held = cases.patient && step.action === "check" && step.expect?.solved && s.stage !== "solved" ? waitSeconds(null, t.reply?.notice) : null;
          if (held) {
            entry.waits.push(held);
            await pause((held + 2) * 1000);
            s = await api("POST", `/tutor/sessions/${s.id}/turns`, { ...body, turnId: randomUUID(), revision: s.revision });
            t = s.turns[s.turns.length - 1];
          }
          entry.status = t.status;
          entry.notice = t.notice;
          entry.reply = t.reply && {
            kind: t.reply.kind,
            basis: t.reply.basis,
            text: t.reply.text,
            notice: t.reply.notice ?? null,
            cases: t.reply.cases.map((c: any) => ({
              input: c.input,
              expected: c.expected,
              returned: c.returned,
              outcome: c.outcome,
            })),
            steps: t.reply.steps.map((st: any) => ({
              index: st.index,
              action: st.action,
              code: st.code,
            })),
            assessment: t.reply.assessment,
          };
          entry.stage = s.stage;
          entry.fullShown = s.steps.full;
          const { rows } = await pool.query(
            "SELECT evidence->>'library' library, evidence->>'libraryStep' step, evidence->>'branch' branch, evidence->>'hintTactic' tactic, evidence->>'move' move, evidence->'validation' validation FROM tutor_turns WHERE id=$1",
            [t.id],
          );
          entry.private = rows[0] ?? null;
        }
        sessions[step.session] = s;
      }
    } catch (error) {
      if (error === SKIP) {
        entry.status = "skipped";
        entry.notice = "No prediction was pending, so this learner reply does not apply.";
      } else
      entry.status = "error";
      entry.notice = `${(error as Error).message} ${JSON.stringify((error as any).body ?? "").slice(0, 200)}`;
    }
    entry.ms = Date.now() - sent;
    entry.requests = await requestsSince(mark);
    results.push(entry);
    console.log(
      `${label} ${step.id} ${entry.status} ${entry.reply?.kind ?? entry.followup?.title ?? ""} ${entry.ms} ms, ${entry.requests.length} request(s)`,
    );
    if (entry.requests.length) await pause(PACE_MS);
  }
  const record = sessions.A ? (await api("GET", "/tutor/record")).entries : [];
  const out = {
    label,
    casesVersion: cases.version,
    phases,
    began,
    finished: new Date().toISOString(),
    configuredModel: reviewModel(),
    visionModel: process.env.OPENROUTER_VISION_MODEL ?? null,
    paidRoute: !!paidRoute(),
    library: process.env.EXPLAINIT_DIAGNOSIS_LIBRARY === "off" ? "off" : "on",
    serverStatus: status,
    uncapped: process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE === "1",
    results,
    record: record.map((e: any) => ({
      task: e.task,
      kind: e.kind,
      observation: e.observation,
      observations: e.observations,
      notes: e.notes,
    })),
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2));
  const all = results.flatMap((r) => r.requests);
  console.log(
    `${label}: ${results.length} steps, ${all.length} provider requests, cost ${all.some((r) => r.cost === null) ? "partly unknown" : all.reduce((a, r) => a + r.cost, 0).toFixed(5)}`,
  );
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
