import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { AppError, UNUSABLE_FEEDBACK } from "../src/lib/openrouter";
import { saveExplanation, ownExplanation, presentExplanation } from "../src/lib/explanation-store";
import { reviewExplanation, publishExplanation } from "../src/lib/review-service";
import { failureCategory } from "../src/lib/failure-category";

// Reproduces the reported "unusable review feedback" states with a replaced fetch.
// Fixture replies only: not live inference, and not a reconstruction of any real incident.
const run = `recovery-check-${randomUUID()}`;
const model = `${run}:free`;
const text = "Factoring gives x(x − 1) = 0, and a product is zero only when a factor is zero, so x is 0 or 1.";
const good = { correctness: 5, reasoning: 4, clarity: 4, material_errors: [], strengths: ["Uses the zero-product principle"], improvements: [],
  evidence: [{ quote: "a product is zero only when a factor is zero", criterion: "reasoning", comment: "States the principle." }], uncertainty: false, uncertainty_reason: "", reference_issue: false };
const badQuote = { ...good, evidence: [{ ...good.evidence[0]!, quote: "the roots are zero and one" }] };

async function main() {
  assert.equal(failureCategory("invalid_output"), "invalid_feedback");
  assert.equal(failureCategory("provider_throttled"), "provider_limit");
  assert.equal(failureCategory("daily_free_quota"), "provider_limit");
  assert.equal(failureCategory("application_rate_limit"), "app_limit");
  assert.equal(failureCategory("timeout"), "provider_unavailable");
  assert.equal(failureCategory("something-new"), "unknown");
  assert.equal(failureCategory(undefined), "unknown");

  const nativeFetch = globalThis.fetch, before = { model: process.env.OPENROUTER_MODEL, key: process.env.OPENROUTER_API_KEY };
  process.env.OPENROUTER_MODEL = model; process.env.OPENROUTER_API_KEY = "fixture-placeholder-not-a-key";
  let completions = 0;
  let onCompletion: (attempt: number) => unknown | Response = () => good;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.endsWith("/models")) return Response.json({ data: [{ id: model, pricing: { prompt: "0", completion: "0" }, supported_parameters: ["response_format", "structured_outputs"] }] });
    if (url.endsWith("/key")) return Response.json({ data: { free_model_daily_requests: { remaining: 10 } } });
    const output = onCompletion(++completions);
    return output instanceof Response ? output : Response.json({ model, choices: [{ finish_reason: "stop", message: { content: JSON.stringify(output) } }], usage: { cost: 0 } });
  };
  const problem = `${run}-problem`, authors: string[] = [];
  try {
    await pool.query("INSERT INTO problems(id,data,shared) VALUES($1,$2,true)", [problem, JSON.stringify({ title: "Recovery fixture", text: "x²=x", steps: [], finalAnswer: "{0,1}" })]);
    const cases = [
      { name: "invalid structure", reply: () => ({ ...good, correctness: 9 }), calls: 1, classification: "invalid_output", category: "invalid_feedback", cause: "schema" },
      { name: "bad quotation, single repair fails", reply: (n: number) => n === 1 ? badQuote : { replacements: [{ path: "evidence.0.quote", quote: "still not in the text" }] }, calls: 2, classification: "invalid_output", category: "invalid_feedback", cause: "non_exact_quote" },
      { name: "provider limit", reply: () => Response.json({ error: { message: "Temporarily throttled by provider", metadata: { provider_name: "Fixture" } } }, { status: 429, headers: { "Retry-After": "45" } }), calls: 1, classification: "provider_throttled", category: "provider_limit", cause: undefined },
    ];
    for (const c of cases) {
      const author = `${run}-${authors.length}`; authors.push(author);
      await pool.query("INSERT INTO learners(id,name) VALUES($1,'Isolated verification fixture')", [author]);
      const draft = await saveExplanation(problem, author, text, 0);
      completions = 0; onCompletion = c.reply;
      await assert.rejects(reviewExplanation(draft.id, author), (e: unknown) => e instanceof AppError && e.classification === c.classification
        && (c.category !== "invalid_feedback" || e.message === UNUSABLE_FEEDBACK), c.name);
      assert.equal(completions, c.calls, `${c.name}: exactly ${c.calls} provider call(s)`);
      // What a refresh shows: draft intact, no score, no approval, an accurate category.
      const row = await ownExplanation(draft.id, author);
      const shown = presentExplanation(row);
      assert.equal(shown.content, text);
      assert.equal(shown.revision, 1);
      assert.equal(shown.state, "review_unavailable");
      assert.equal(shown.review, null);
      assert.equal(shown.failure!.category, c.category);
      assert.equal(shown.failure!.retryAfter, c.category === "provider_limit" ? "45" : null);
      assert.deepEqual(Object.keys(shown.failure!).sort(), ["category", "classification", "message", "retryAfter"], "diagnostics stay on the server");
      assert.equal(/wrong|incorrect|error in your/i.test(shown.failure!.message), false, "the message does not imply the learner's answer was wrong");
      // The saved private diagnostics are enough to tell these causes apart afterwards.
      assert.equal(row.failure.validationCause, c.cause);
      if (c.calls === 2) assert.equal(row.failure.repairAttempted, true);
      assert.equal(JSON.stringify(row.failure).includes("roots are zero"), false, "no learner text or model quotation in diagnostics");
      await assert.rejects(publishExplanation(draft.id, author), (e: unknown) => e instanceof AppError && e.status === 409);
      // Retry on the same valid saved revision succeeds once the reviewer returns usable feedback.
      await pool.query("DELETE FROM inference_requests WHERE author_id=$1", [author]);
      completions = 0; onCompletion = () => good;
      const retried = await reviewExplanation(draft.id, author);
      assert.equal(retried.state, "eligible");
      assert.equal(retried.revision, 1);
      assert.equal(retried.failure, null);
      assert.equal(retried.review!.combined, 90);
    }
    // A repair that the app's own request budget blocks is recorded as such, separately from a bad repair.
    const author = `${run}-${authors.length}`; authors.push(author);
    await pool.query("INSERT INTO learners(id,name) VALUES($1,'Isolated verification fixture')", [author]);
    const draft = await saveExplanation(problem, author, text, 0);
    await pool.query("INSERT INTO inference_requests(id,author_id,status,model,kind) VALUES($1,$2,'success',$3,'review')", [randomUUID(), author, model]);
    completions = 0; onCompletion = () => badQuote;
    await assert.rejects(reviewExplanation(draft.id, author), (e: unknown) => e instanceof AppError && e.message === UNUSABLE_FEEDBACK);
    assert.equal(completions, 1);
    assert.equal((await ownExplanation(draft.id, author)).failure.repairFailure, "application_rate_limit");
    console.info("PASS legacy review recovery (fixtures): invalid structure, failed single quote repair, provider limit and budget-blocked repair each keep the draft, grant no score or approval, expose only an accurate category, and allow a successful retry on the same revision");
    console.info("The cause of the originally reported incident is not established by these fixtures.");
  } finally {
    globalThis.fetch = nativeFetch;
    for (const [k, v] of [["OPENROUTER_MODEL", before.model], ["OPENROUTER_API_KEY", before.key]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await pool.query("DELETE FROM review_cache WHERE review->>'model'=$1", [model]);
    await pool.query("DELETE FROM inference_requests WHERE author_id=ANY($1::text[])", [authors]);
    await pool.query("DELETE FROM explanation_revisions WHERE explanation_id IN (SELECT id FROM explanations WHERE author_id=ANY($1::text[]))", [authors]);
    await pool.query("DELETE FROM explanations WHERE author_id=ANY($1::text[])", [authors]);
    await pool.query("DELETE FROM problems WHERE id=$1", [problem]);
    await pool.query("DELETE FROM learners WHERE id=ANY($1::text[])", [authors]);
    await pool.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
