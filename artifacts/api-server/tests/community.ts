import assert from "node:assert/strict";
import sharp from "sharp";
import { pool } from "@workspace/db";
import { assessReview } from "../src/lib/review-policy";
import { publishExplanation,reviewExplanation } from "../src/lib/review-service";
import { saveExplanation, ownExplanation, visibleProblem, presentExplanation } from "../src/lib/explanation-store";
import { helpful,report,rewards } from "../src/lib/community-service";
import { confirmSubmission,textHash,solutionSchema } from "../src/lib/problem-service";
import { validateImage,MAX_IMAGE } from "../src/lib/private-images";
import { classifyProvider, AppError } from "../src/lib/openrouter";

async function main() {
  assert.equal(classifyProvider(429,{error:{message:"Rate limit exceeded"}}),"rate_limit_unknown");
  assert.equal(classifyProvider(429,{error:{message:"Temporarily rate limited upstream",metadata:{provider_name:"Test"}}}),"provider_throttled");
  assert.equal(classifyProvider(429,{error:{message:"Free daily quota exhausted"}}),"daily_free_quota");
  assert.equal(classifyProvider(402,{}),"account_key_limit");
  assert.equal(classifyProvider(400,{error:{message:"response_format unsupported"}}),"structured_output_incompatible");
  assert.equal(presentExplanation({state:"review_uncertain",review:null,updated_at:new Date()}).state,"review_unavailable");
  assert.equal(presentExplanation({state:"review_uncertain",review:{uncertainty:true},updated_at:new Date()}).state,"review_uncertain");
  const valid = await sharp({create:{width:20,height:20,channels:3,background:"#ffffff"}}).png().toBuffer();
  await validateImage(valid,"image/png");
  await assert.rejects(validateImage(valid,"image/jpeg"));
  await assert.rejects(validateImage(Buffer.from("not a picture"),"image/png"));
  await assert.rejects(validateImage(valid.subarray(0,30),"image/png"));
  await assert.rejects(validateImage(Buffer.alloc(MAX_IMAGE+1),"image/png"));
  const bomb = await sharp({create:{width:4100,height:4100,channels:3,background:"#fff"}}).png().toBuffer();
  await assert.rejects(validateImage(bomb,"image/png"));
  assert.equal(textHash("x=1"),textHash(" x=1\r\n"));
  assert.notEqual(textHash("if x:\n return 1"),textHash("if x:\nreturn 1"));
  assert.equal(solutionSchema.safeParse({title:"?",subject:"maths",tags:[],assumptions:[],steps:[],final_answer:"",uncertainty:false,uncertainty_reason:""}).success,false);
  console.info("PASS provider classifications, legacy unavailable mapping, JPG/PNG content/size/full decode/pixel limits, exact duplicate normalization, strict solution schema");

  const author=`verification-${crypto.randomUUID()}`;
  const voters=Array.from({length:12},() => `verification-${crypto.randomUUID()}`);
  const people=[author,...voters];
  const pid=`verification-${crypto.randomUUID()}`;
  const privateId=`verification-${crypto.randomUUID()}`;
  const review=assessReview({correctness:4,reasoning:4,clarity:4,material_errors:[],strengths:[],improvements:[],
    evidence:[{quote:"zero",criterion:"reasoning",comment:"References the zero product."}],uncertainty:false,uncertainty_reason:"",reference_issue:false},"because zero product","unit-policy-only");
  try {
    for (const id of people) await pool.query("INSERT INTO learners(id,name) VALUES($1,'Isolated verification record')",[id]);
    const data={id:pid,title:"SQL verification",text:"Exact private test 823491",subject:"maths",tags:[],assumptions:[],steps:[],finalAnswer:"0",checked:false,exampleExplanation:""};
    await pool.query("INSERT INTO problems(id,data,owner_id,text_hash) VALUES($1,$2,$3,$4)",[pid,JSON.stringify(data),author,textHash(data.text)]);
    await pool.query("INSERT INTO problems(id,data,owner_id,text_hash) VALUES($1,$2,$3,$4)",[privateId,JSON.stringify({...data,id:privateId}),voters[0],textHash(data.text)]);
    await assert.rejects(visibleProblem(pid,voters[0]),(e:unknown) => e instanceof AppError && e.status===404);
    const ownMatch=await confirmSubmission(author,data.text);
    assert.deepEqual(ownMatch.duplicates.map(d=>d.id),[pid]);
    const hidden=await confirmSubmission(voters[1],data.text);
    assert.equal(hidden.duplicates.length,0);
    let draft=await saveExplanation(pid,author,"Because a zero product has a zero factor. This covers the whole solution.",0);
    await pool.query("UPDATE explanations SET state='eligible',review=$2 WHERE id=$1",[draft.id,JSON.stringify(review)]);
    await assert.rejects(publishExplanation(draft.id,author)); // explicit sharing required
    await pool.query("UPDATE problems SET shared=true WHERE id=$1",[pid]);
    await Promise.all(Array.from({length:5},()=>publishExplanation(draft.id,author)));
    assert.equal((await rewards(author))[0].xp,20);
    await assert.rejects(helpful(draft.id,author,1,true));
    await assert.rejects(pool.query("INSERT INTO helpful_votes(explanation_id,author_id,voter_id,revision) VALUES($1,$2,$2,1)",[draft.id,author]));
    await assert.rejects(pool.query("INSERT INTO helpful_votes(explanation_id,author_id,voter_id,revision) VALUES($1,$2,$3,1)",[draft.id,voters[1],voters[0]]));
    await assert.rejects(helpful(draft.id,voters[0],2,true));
    await Promise.all(voters.map(v=>helpful(draft.id,v,1,true)));
    await Promise.all(Array.from({length:4},()=>helpful(draft.id,voters[0],1,true)));
    assert.equal((await pool.query("SELECT count(*)::int n FROM helpful_votes WHERE explanation_id=$1",[draft.id])).rows[0].n,12);
    let reward=(await rewards(author))[0];
    assert.equal(reward.xp,40);assert.equal(reward.voteXp,20);
    assert.deepEqual(reward.badges,["First Explanation","Community Helper"]);
    for (const v of voters.slice(0,4)) await helpful(draft.id,v,1,false);
    assert.equal((await rewards(author))[0].xp,36);
    draft=await saveExplanation(pid,author,"A private zero product revision still preserves the approved public snapshot.",1);
    await pool.query("UPDATE explanations SET state='review_unavailable',review=NULL WHERE id=$1",[draft.id]);
    assert.equal((await ownExplanation(draft.id,author)).published.revision,1);
    await assert.rejects(publishExplanation(draft.id,author));
    assert.equal((await rewards(author))[0].xp,36);
    // Simulated FAILURE only: never a simulated approval or substitute for live reviews.
    const originalFetch=globalThis.fetch;
    globalThis.fetch=async(input) => {
      const url=String(input);
      if(url.endsWith("/models")) return Response.json({data:[{id:process.env.OPENROUTER_MODEL || "openrouter/free",pricing:{prompt:"0",completion:"0"},supported_parameters:["response_format"]}]});
      if(url.endsWith("/key")) return Response.json({data:{free_model_daily_requests:{remaining:40}}});
      return Response.json({error:{message:"Temporarily throttled by provider",metadata:{provider_name:"Failure test"}}},{status:429,headers:{"Retry-After":"60"}});
    };
    try {
      await assert.rejects(reviewExplanation(draft.id,author),(e:unknown)=>e instanceof AppError && e.classification==="provider_throttled");
    } finally {globalThis.fetch=originalFetch;}
    const failed=await ownExplanation(draft.id,author);
    assert.equal(failed.state,"review_unavailable");
    assert.equal(failed.review,null);
    assert.equal(failed.failure.classification,"provider_throttled");
    assert.equal(failed.failure.retryAfter,"60");
    assert.equal(failed.published.revision,1);
    await assert.rejects(publishExplanation(draft.id,author));
    await report(voters[0],{problemId:pid,explanationId:draft.id,revision:1,reason:"This is an isolated verification report."});
    await assert.rejects(helpful(draft.id,voters[0],1,true));
    assert.equal((await rewards(author))[0].voteXp,0);
    await pool.query("UPDATE explanations SET state='eligible',review=$2 WHERE id=$1",[draft.id,JSON.stringify(review)]);
    await publishExplanation(draft.id,author);
    assert.equal((await rewards(author))[0].xp,20);
    await assert.rejects(helpful(draft.id,voters[0],1,true));
    await helpful(draft.id,voters[0],2,true);
    await helpful(draft.id,voters[0],2,false);
    assert.equal((await rewards(author))[0].xp,20);
    await report(author,{problemId:pid,reason:"The reference needs independent checking."});
    await assert.rejects(publishExplanation(draft.id,author));
    console.info("PASS SQL private default/non-disclosure, confirmation persistence, explicit share, concurrent publication/vote idempotency, database self-vote/identity constraints, stale versions, 20+20 cap, undo, badge thresholds, unavailable revision snapshots, report exclusions, republish without extra XP, reference flag");
    console.info("Policy fixtures above are isolated and cleaned; NOT live review evidence.");
  } finally {
    await pool.query("DELETE FROM reports WHERE problem_id=ANY($1::text[])",[[pid,privateId]]);
    await pool.query("DELETE FROM helpful_votes WHERE author_id=$1",[author]);
    await pool.query("DELETE FROM publication_awards WHERE author_id=$1",[author]);
    await pool.query("DELETE FROM explanation_revisions WHERE explanation_id IN (SELECT id FROM explanations WHERE author_id=$1)",[author]);
    await pool.query("DELETE FROM explanations WHERE author_id=$1",[author]);
    await pool.query("DELETE FROM submissions WHERE owner_id=ANY($1::text[])",[people]);
    await pool.query("DELETE FROM inference_requests WHERE author_id=ANY($1::text[])",[people]);
    await pool.query("DELETE FROM problems WHERE id=ANY($1::text[])",[[pid,privateId]]);
    await pool.query("DELETE FROM learners WHERE id=ANY($1::text[])",[people]);
    await pool.end();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
