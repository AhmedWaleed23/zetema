import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { assessReview, eligible, QuoteValidationError, normalizeQuote, applyQuoteRepair, sameAssessmentExceptQuotes } from "../src/lib/review-policy";
import { AppError, requestReview, UNUSABLE_FEEDBACK } from "../src/lib/openrouter";
import { saveExplanation, ownExplanation } from "../src/lib/explanation-store";
import { reviewExplanation, publishExplanation } from "../src/lib/review-service";

const original = "Use $x^{2} - x = 0$.\r\nThen x(x − 1) = 0,\nso x ∈ {0, 1}. A café example.";
const base = {
  correctness:4, reasoning:4, clarity:4, material_errors:[], strengths:["Clear reasoning"],
  improvements:[], evidence:[{quote:"x(x − 1) = 0",criterion:"reasoning",comment:"Explains factoring."}],
  uncertainty:false, uncertainty_reason:"", reference_issue:false,
};
const withQuote = (quote: string) => ({...base,evidence:[{...base.evidence[0],quote}]});
const patch = {replacements:[{path:"evidence.0.quote",quote:base.evidence[0].quote}]};
const output = (assessment: unknown) => ({output:assessment,model:"fixture:free",usage:{cost:0}});
const isUnusable = (e: unknown) => e instanceof AppError && e.classification === "invalid_output" && e.message === UNUSABLE_FEEDBACK;

async function unitChecks() {
  for (const quote of ["$x^{2} - x = 0$", "Then x(x − 1) = 0,\nso x ∈ {0, 1}.",
    "Then x(x − 1) = 0, so x ∈ {0, 1}.", "A cafe\u0301 example."]) {
    assert.equal(eligible(assessReview(withQuote(quote), original, "fixture"),false),true);
  }
  assert.equal(normalizeQuote("a\u00a0 b\r\nc"),"a b c");
  for (const quote of ["x² - x = 0", "$x^2 - x = 0$", "x(x - 1) = 0", "x ∉ {0, 1}",
    "x ∈ {1}", "x ∈ {0,1}", "x(x − 1) ≠ 0", "x(x − 1) = O", " \r\n", "x\u200b(x − 1) = 0"]) {
    assert.throws(() => assessReview(withQuote(quote),original,"fixture"),QuoteValidationError);
  }
  assert.throws(() => assessReview(withQuote("a".repeat(241)), "a".repeat(241), "fixture",240), QuoteValidationError);
  assert.equal(eligible(assessReview(withQuote("a".repeat(241)), "a".repeat(241), "fixture"),false),true,
    "Previously valid long quotations are not retroactively invalidated at publication");
  const fabricated = withQuote("The roots are zero and one.");
  let calls = 0;
  const successful = await requestReview("problem","reference",original,undefined,async (_prompt,data) => {
    calls++;
    assert.equal((data as any).learner_explanation,original);
    if (calls === 1) return output(fabricated);
    assert.deepEqual((data as any).validation_errors,["evidence.0.quote"]);
    assert.deepEqual((data as any).original_assessment,fabricated);
    return output(patch);
  });
  assert.equal(calls,2);
  assert.equal(successful.review.combined,80);
  calls = 0;
  await assert.rejects(requestReview("p","r",original,undefined,async () => {
    calls++; return output(fabricated);
  }),isUnusable);
  assert.equal(calls,2,"Never make a third repair attempt");
  calls = 0;
  await assert.rejects(requestReview("p","r",original,undefined,async () => {
    calls++; return output(calls === 1 ? fabricated : {...base,correctness:5});
  }),isUnusable);
  assert.equal(calls,2,"Repair may not change scores");
  const material = {...fabricated,correctness:2,material_errors:[{quote:"invented",issue:"Essential error",suggestion:"Reconsider"}]};
  calls = 0;
  await assert.rejects(requestReview("p","r",original,undefined,async () => {
    calls++; return output(calls === 1 ? material : base);
  }),isUnusable);
  calls = 0;
  const rejected = await requestReview("p","r",original,undefined,async () => {
    calls++; return output(calls === 1 ? material : {replacements:[
      ...patch.replacements,{path:"material_errors.0.quote",quote:"x(x − 1) = 0"},
    ]});
  });
  assert.equal(eligible(rejected.review,false),false,"Repair never removes a material-error publication block");
  calls = 0;
  await assert.rejects(requestReview("p","r",original,undefined,async () => {
    calls++; return output({...base,correctness:9});
  }),isUnusable);
  assert.equal(calls,1,"Malformed schemas do not trigger quote repair");
  calls = 0;
  await assert.rejects(requestReview("p","r",original,undefined,async () => {
    calls++; throw new AppError(503,"Quota unavailable","daily_free_quota");
  }),e => e instanceof AppError && e.classification === "daily_free_quota");
  assert.equal(calls,1,"Provider failures do not trigger repair");
  calls = 0;
  await assert.rejects(requestReview("p","r",original,{
    reserve:async () => {throw new AppError(429,"App limit","application_rate_limit");},
    finish:async () => {assert.fail("No repair was reserved");},
    fail:async () => {assert.fail("No repair was reserved");},
  },async () => {calls++;return output(fabricated);}),isUnusable);
  assert.equal(calls,1,"Repair requires its own application budget");
  const repaired = applyQuoteRepair(fabricated,["evidence.0.quote"],patch);
  assert.equal(sameAssessmentExceptQuotes(fabricated,repaired),true);
  assert.equal(fabricated.evidence[0].quote,"The roots are zero and one.","Original response is immutable");
  assert.throws(() => applyQuoteRepair(fabricated,["evidence.0.quote"],{...patch,correctness:5}));
  assert.throws(() => applyQuoteRepair(fabricated,["evidence.0.quote"],{replacements:[{path:"correctness",quote:"5"}]}));
  assert.throws(() => applyQuoteRepair(fabricated,["evidence.0.quote"],{replacements:[]}));
  assert.throws(() => applyQuoteRepair(fabricated,["evidence.0.quote","evidence.1.quote"],{replacements:[
    ...patch.replacements,...patch.replacements,
  ]}));
  const latex = String.raw`For $x>0$, the derivative of $\sqrt{x}$ is $\frac{1}{2\sqrt{x}}$.`;
  const latexQuote = String.raw`$\frac{1}{2\sqrt{x}}$`;
  const latexFeedback = applyQuoteRepair(fabricated,["evidence.0.quote"],
    {replacements:[{path:"evidence.0.quote",quote:latexQuote}]});
  assert.equal(eligible(assessReview(latexFeedback,latex,"fixture"),false),true);
  console.info("PASS LaTeX/Unicode/line-break quotations, symbol-preserving normalization, strict repair bounds and immutable assessment");
}

async function serviceChecks() {
  // Deterministic provider fixtures are NOT live inference or learner approvals.
  // No credentials are read, printed, or sent; fetch is replaced for this process.
  const nativeFetch = globalThis.fetch;
  const authors: string[] = [];
  const problem = `quote-regression-${crypto.randomUUID()}`;
  const model = `${problem}:free`;
  const before = process.env.OPENROUTER_MODEL;
  process.env.OPENROUTER_MODEL = model;
  let completions = 0;
  let onCompletion: (attempt: number) => Promise<unknown>;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/models")) return Response.json({data:[{id:model,
      pricing:{prompt:"0",completion:"0"},supported_parameters:["response_format","structured_outputs"]}]});
    if (url.endsWith("/key")) return Response.json({data:{free_model_daily_requests:{remaining:10}}});
    assert.ok(url.endsWith("/chat/completions"),"No unexpected network destination");
    const body = JSON.parse(init!.body as string);
    assert.deepEqual(body.provider,{max_price:{prompt:0,completion:0},allow_fallbacks:false,require_parameters:true});
    assert.equal(body.model,model);
    const data = JSON.parse(body.messages[1].content).untrusted_data;
    assert.equal(data.learner_explanation,original);
    const assessment = await onCompletion(++completions);
    return Response.json({model,choices:[{finish_reason:"stop",
      message:{content:JSON.stringify(assessment)}}],usage:{cost:0}});
  };
  try {
    await pool.query("INSERT INTO problems(id,data,shared) VALUES($1,$2,true)",[problem,
      JSON.stringify({title:"Quotation regression fixture",text:"x²=x",steps:[],finalAnswer:"{0,1}"})]);
    for (const scenario of ["repair-fails","repair-succeeds","revision-changes","revision-changes-during-repair"]) {
      const author = `quote-regression-${crypto.randomUUID()}`; authors.push(author);
      await pool.query("INSERT INTO learners(id,name) VALUES($1,'Isolated verification fixture')",[author]);
      const draft = await saveExplanation(problem,author,original,0);
      completions = 0;
      onCompletion = async attempt => {
        if ((scenario === "revision-changes" && attempt === 1) ||
          (scenario === "revision-changes-during-repair" && attempt === 2)) {
          await saveExplanation(problem,author,`${original}\nNew saved revision.`,1);
        }
        return attempt === 2 ? {replacements:[{path:"evidence.0.quote",
          quote:scenario === "repair-fails" ? "still invented" : base.evidence[0].quote}]} : withQuote("invented quotation");
      };
      if (scenario === "repair-succeeds") {
        const result = await reviewExplanation(draft.id,author);
        assert.equal(result.state,"eligible");
        assert.equal(result.content,original);
        assert.equal(result.revision,1);
        assert.equal(completions,2);
      } else {
        await assert.rejects(reviewExplanation(draft.id,author),e =>
          scenario.startsWith("revision-changes") ? e instanceof AppError && e.status === 409 : isUnusable(e));
        const saved = await ownExplanation(draft.id,author);
        assert.equal(saved.review,null);
        assert.equal(saved.published,null);
        assert.equal(saved.state,scenario.startsWith("revision-changes") ? "draft" : "review_unavailable");
        assert.equal(saved.content,scenario.startsWith("revision-changes") ? `${original}\nNew saved revision.` : original);
        assert.equal(completions,scenario === "revision-changes" ? 1 : 2);
        await assert.rejects(publishExplanation(draft.id,author),e => e instanceof AppError && e.status === 409);
        if (saved.failure) assert.equal(JSON.stringify(saved.failure).includes("invented quotation"),false);
      }
      const {rows} = await pool.query("SELECT kind,status FROM inference_requests WHERE author_id=$1 ORDER BY created_at",[author]);
      assert.equal(rows.length,scenario === "revision-changes" ? 1 : 2);
      if (rows.length === 2) assert.equal(rows[1].kind,"review_quote_repair");
    }
    console.info("PASS persisted unavailable drafts, independent repair accounting, revision-race protection, publication blocked; no real inference used");
  } finally {
    globalThis.fetch = nativeFetch;
    if (before === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = before;
    for (const author of authors) {
      await pool.query("DELETE FROM review_cache WHERE review->>'model'=$1",[model]);
      await pool.query("DELETE FROM inference_requests WHERE author_id=$1",[author]);
      await pool.query("DELETE FROM explanation_revisions WHERE explanation_id IN (SELECT id FROM explanations WHERE author_id=$1)",[author]);
      await pool.query("DELETE FROM explanations WHERE author_id=$1",[author]);
      await pool.query("DELETE FROM learners WHERE id=$1",[author]);
    }
    await pool.query("DELETE FROM problems WHERE id=$1",[problem]);
  }
}
async function main() {
  try { await unitChecks(); await serviceChecks(); } finally { await pool.end(); }
}
main().catch(() => { console.error("FAIL quotation regression checks (private fixture details suppressed)"); process.exitCode=1; });
