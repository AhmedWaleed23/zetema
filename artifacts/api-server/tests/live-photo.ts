import assert from "node:assert/strict";
import sharp from "sharp";
import { pool } from "@workspace/db";
import { reserveUpload,transcribe,confirmSubmission,generate } from "../src/lib/problem-service";
import { privateFile } from "../src/lib/private-images";

// Explicit opt-in live free-only diagnostic. Isolated records, no publication/awards.
async function main() {
  const owner=`verification-${crypto.randomUUID()}`;
  let uploadId:string|undefined,problemId:string|undefined;
  try {
    await pool.query("INSERT INTO learners(id,name) VALUES($1,'Isolated live diagnostic')",[owner]);
    const lines=["Explain total(4) and why recursion stops.","Assume n is a nonnegative integer.","","def total(n):","    if n == 0:","        return 0","    return n + total(n - 1)"];
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="400"><rect width="100%" height="100%" fill="white"/>${lines.map((line,i)=>`<text x="30" y="${40+i*44}" font-family="DejaVu Sans Mono" font-size="26" xml:space="preserve">${line}</text>`).join("")}</svg>`;
    const image=await sharp(Buffer.from(svg)).png().toBuffer();
    const reservation=await reserveUpload(owner,image.length,"image/png");
    uploadId=reservation.id;
    const response=await fetch(reservation.uploadURL,{method:"PUT",headers:{"Content-Type":"image/png"},body:image});
    assert.equal(response.ok,true);
    const transcription=await transcribe(uploadId,owner);
    assert.equal(transcription.needs_confirmation,true);
    assert.match(transcription.problem_text,/total/);
    console.info(JSON.stringify({stage:"transcription",needsConfirmation:true,ambiguities:transcription.ambiguities.length,textLength:transcription.problem_text.length}));
    // Explicit confirmation here, not automatic in the application.
    const saved=await confirmSubmission(owner,transcription.problem_text,uploadId);
    const solution=await generate(saved.id,owner);
    problemId=solution.id;
    assert.equal(solution.shared,false);
    assert.equal(solution.checked,false);
    assert.equal(solution.uncertainty,false);
    assert.match(solution.finalAnswer,/10|ten/i);
    const requests=(await pool.query("SELECT count(*)::int n FROM inference_requests WHERE author_id=$1",[owner])).rows[0].n;
    const reused=await generate(saved.id,owner);
    assert.equal(reused.id,problemId);
    assert.equal((await pool.query("SELECT count(*)::int n FROM inference_requests WHERE author_id=$1",[owner])).rows[0].n,requests);
    const usage=(await pool.query("SELECT kind,status,model,usage FROM inference_requests WHERE author_id=$1 ORDER BY created_at",[owner])).rows;
    console.info(JSON.stringify({stage:"solution",subject:solution.subject,steps:solution.steps.length,finalAnswer:solution.finalAnswer,private:true,reusedWithoutInference:true,usage}));
  } finally {
    await pool.query("DELETE FROM submissions WHERE owner_id=$1",[owner]);
    if(problemId) await pool.query("DELETE FROM problems WHERE id=$1",[problemId]);
    if(uploadId) {await privateFile(uploadId).delete({ignoreNotFound:true});await pool.query("DELETE FROM uploads WHERE id=$1",[uploadId]);}
    await pool.query("DELETE FROM inference_requests WHERE author_id=$1",[owner]);
    await pool.query("DELETE FROM learners WHERE id=$1",[owner]);
    await pool.end();
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
