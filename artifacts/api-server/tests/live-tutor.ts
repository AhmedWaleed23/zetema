import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { aiAvailable, reviewModel } from "../src/lib/openrouter";
import { confirmSubmission } from "../src/lib/problem-service";
import {
  getSession,
  startSession,
  submitTurn,
  startFollowUp,
  learningRecord,
  type Action,
} from "../src/lib/tutor/service";

// Live tutor check: one complete journey on a problem the app has never seen, through the real
// services, provider and runner. It spends real requests (about 8) and waits between them to stay
// inside the app's 2-per-minute limit. It refuses to run against a scripted or missing provider.
const PROBLEM = `Write compress(text) that returns the run-length encoding of a string of lowercase letters as a list of (letter, count) pairs in order of appearance. Consecutive equal letters form one run. The empty string gives an empty list. Your function must run in O(n) time.
Example: compress("aaabcc") returns [("a", 3), ("b", 1), ("c", 2)].`;
// A plausible wrong attempt: it never records the final run.
const FLAWED = `def compress(text):
    out = []
    count = 1
    for i in range(1, len(text)):
        if text[i] == text[i - 1]:
            count += 1
        else:
            out.append((text[i - 1], count))
            count = 1
    return out
`;
// A correct solution written differently from the obvious reference.
const CORRECT = `def compress(text):
    out = []
    for ch in text:
        if out and out[-1][0] == ch:
            out[-1] = (ch, out[-1][1] + 1)
        else:
            out.append((ch, 1))
    return out
`;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const model = reviewModel();
  if (
    !aiAvailable() ||
    /fixture|placeholder/i.test(`${model} ${process.env.OPENROUTER_API_KEY}`) ||
    process.env.HARNESS_PROVIDER === "fixture"
  ) {
    console.error(
      "BLOCKED: no authorized live provider. Set OPENROUTER_API_KEY (and a free OPENROUTER_MODEL) in the API server's private environment. A scripted provider cannot satisfy this check.",
    );
    process.exit(2);
  }
  const owner = `live-tutor-${randomUUID()}`;
  await pool.query(
    "INSERT INTO learners(id,name) VALUES($1,'Live tutor check')",
    [owner],
  );
  const transcript: unknown[] = [];
  try {
    const began = Date.now();
    let s = await startSession(owner, {
      submissionId: (await confirmSubmission(owner, PROBLEM)).id,
    });
    while (s.plan.status === "preparing" && Date.now() - began < 180_000) {
      await pause(2000);
      s = await getSession(owner, s.id);
    }
    console.log(
      `plan: ${s.plan.status} in ${Date.now() - began} ms; title "${s.plan.title}"; checked cases ${s.plan.checkedCases}; can check ${s.plan.canCheck}; note "${s.plan.note}"`,
    );
    assert.equal(s.plan.status, "ready", "plan must finish and be ready");
    assert.ok(s.plan.canCheck && s.plan.checkedCases >= 3, "need three verified cases");
    const turn = async (
      label: string,
      action: Action,
      draft: string,
      message = "",
    ) => {
      await pause(32_000);
      const sent = Date.now();
      const turnId = randomUUID();
      s = await submitTurn(owner, s.id, {
        turnId,
        revision: s.revision,
        draft,
        action,
        message,
        selection: null,
        input: "",
        stepIndex: null,
      });
      const t = s.turns.find((item) => item.id === turnId);
      assert.ok(t, label + ": response missing");
      transcript.push({
        label,
        action,
        message,
        ms: Date.now() - sent,
        status: t.status,
        notice: t.notice,
        reply: t.reply && {
          kind: t.reply.kind,
          basis: t.reply.basis,
          text: t.reply.text,
          cases: t.reply.cases,
          assessment: t.reply.assessment,
          notice: t.reply.notice,
        },
      });
      console.log(
        `${label}: ${t.status} ${t.reply?.kind ?? ""} (${Date.now() - sent} ms)`,
      );
      assert.equal(t.status, "delivered", label + ": " + (t.notice ?? t.status));
      assert.ok(t.reply?.text.trim() && t.reply.kind !== "notice", label + ": no useful reply");
      return t;
    };
    const definition = await turn(
      "novice question on an empty draft",
      "ask",
      "",
      "What does run-length encoding mean? Please don't tell me how to write it.",
    );
    assert.equal(definition.reply?.basis, "model");
    assert.ok(["answer", "explain"].includes(definition.reply.kind));
    const syntax = await turn(
      "syntax only, no solution",
      "ask",
      FLAWED,
      "Just tell me whether out.append((text[i - 1], count)) is valid Python. Nothing else please.",
    );
    assert.equal(syntax.reply?.kind, "answer", "syntax-only request got a different move");
    assert.equal(syntax.reply.cases.length + syntax.reply.steps.length, 0);
    assert.equal(syntax.reply.assessment, null);
    const flawed = await turn("flawed attempt checked", "check", FLAWED);
    assert.equal(flawed.reply?.assessment?.output, "failed");
    assert.notEqual(s.stage, "solved");
    assert.ok(flawed.reply.cases.some((c) => c.outcome === "mismatch"), "missing verified mismatch");
    const hint = await turn(
      "one hint, no code",
      "ask",
      FLAWED,
      "Give me one small hint about what I am missing, no code.",
    );
    assert.ok(hint.reply?.basis === "model" && ["hint", "question", "predict", "explain"].includes(hint.reply.kind));
    assert.equal(hint.reply.steps.length, 0);
    assert.doesNotMatch(hint.reply.text, /```/, "no-code hint contained a code block");
    const accepted = await turn(
      "different correct solution checked",
      "check",
      CORRECT,
    );
    console.log(
      `accepted: ${s.stage === "solved"} (assessment ${JSON.stringify(accepted.reply?.assessment)})`,
    );
    assert.equal(accepted.reply?.assessment?.output, "passed");
    assert.equal(accepted.reply.assessment.verdict, "solved", "valid alternative was rejected");
    assert.equal(s.stage, "solved");
    await pause(62_000);
    const child = await startFollowUp(owner, s.id);
    assert.equal(child.kind, "followup", child.followUp.note || "follow-up unavailable");
    assert.equal(child.parentSessionId, s.id);
    assert.ok(child.plan.canCheck && !child.firstAttemptRecorded);
    console.log("Follow-up problem", child.problem.title, child.problem.text);
    // A fixed, intentionally naive response tests independence bookkeeping.
    // Semantic transfer and a genuine solution require a separate learner trial.
    s = child;
    const first = await turn("first unassisted transfer submission", "check", CORRECT);
    s = await getSession(owner, child.id);
    assert.ok(s.firstAttemptRecorded);
    const entry = (await learningRecord(owner)).entries.find((e) => e.sessionId === child.id);
    assert.equal(entry?.firstAttempt?.turnId, first.id);
    assert.equal(entry.firstAttempt.unaided, true);
    const { rows } = await pool.query(
      "SELECT kind,status,model,usage,failure->>'classification' classification,failure->>'validationCause' cause,created_at FROM inference_requests WHERE author_id=$1 ORDER BY created_at",
      [owner],
    );
    for (const kind of ["tutor_plan", "tutor_turn", "tutor_followup"]) {
      assert.ok(rows.some((r) => r.kind === kind && r.status === "success" && r.model), "missing live evidence for " + kind);
    }
    console.log(
      JSON.stringify(
        {
          configuredModel: model,
          serverSideRequests: rows,
          transcript,
          record: (await learningRecord(owner)).entries,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    const audit = await pool.query(
      "SELECT kind,status,model,failure->>'classification' AS classification,failure->>'validationCause' AS cause FROM inference_requests WHERE author_id=$1 ORDER BY created_at",
      [owner],
    );
    console.error("Test requests and transcript up to the failure", JSON.stringify({ requests: audit.rows, transcript }, null, 2));
    throw error;
  } finally {
    for (const table of ["tutor_turns", "tutor_sessions", "tutor_plans"])
      await pool.query(`DELETE FROM ${table} WHERE owner_id=$1`, [owner]);
    await pool.query("DELETE FROM inference_requests WHERE author_id=$1", [
      owner,
    ]);
    await pool.query("DELETE FROM submissions WHERE owner_id=$1", [owner]);
    await pool.query("DELETE FROM learners WHERE id=$1", [owner]);
  }
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
