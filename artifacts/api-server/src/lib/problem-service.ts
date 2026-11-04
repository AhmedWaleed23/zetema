import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { pool } from "@workspace/db";
import { TranscribeImageResponse } from "@workspace/api-zod";
import { AppError, requestStructured, reviewModel } from "./openrouter";
import { TRANSCRIPTION_PROMPT, SOLUTION_PROMPT } from "./prompts";
import { reserveInference, finishInference, failInference } from "./inference-budget";
import { loadValidatedImage, uploadURL } from "./private-images";
import { visibleProblem } from "./explanation-store";
import { zodToJsonSchema } from "zod-to-json-schema";

export const TAXONOMY = ["algebra","equations","factorization","domain-restrictions","multivariable-calculus","partial-derivatives","stationary-points","saddle-points","python","recursion","base-case","call-stack","arithmetic","fractions","geometry","calculus","derivatives","loops","variables","conditionals","functions","arrays","debugging"] as const;
const short = z.string().max(2000);
export const solutionSchema = z.object({
  title:z.string().min(1).max(160),subject:z.enum(["maths","programming"]),
  tags:z.array(z.enum(TAXONOMY)).max(8),
  assumptions:z.array(short).max(15),
  steps:z.array(z.object({index:z.number().int().min(1).max(30),expression_or_code:short,action:short}).strict()).max(30),
  final_answer:short,uncertainty:z.boolean(),uncertainty_reason:short,
}).strict().superRefine((s,c) => {
  if ((!s.uncertainty && (!s.steps.length || !s.final_answer.trim())) ||
    (s.uncertainty && !s.uncertainty_reason.trim()) || s.steps.some((step,i) => step.index !== i+1)) {
    c.addIssue({code:"custom",message:"Missing solution or clarification, or nonsequential steps"});
  }
});
export function textHash(text: string) {
  // Preserve case, symbols and indentation: collapsing them changes programming problems.
  return createHash("sha256").update(text.replace(/\r\n?/g,"\n").trim().normalize("NFC")).digest("hex");
}
export function presentProblem(p: any, viewer: string, count = 0) {
  return {...p.data, flagged:p.flagged,solutionVersion:p.solution_version,publishedCount:count,shared:p.shared,isOwner:p.owner_id === viewer};
}
export async function reserveUpload(owner: string, size: number, contentType: string) {
  const client = await pool.connect();
  const id = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('explainit-upload-budget'))");
    const { rows } = await client.query(`SELECT count(*)::int total,
      count(*) FILTER (WHERE owner_id=$1)::int personal,
      count(*) FILTER (WHERE owner_id=$1 AND created_at>now()-interval '1 minute')::int recent
      FROM uploads WHERE created_at>now()-interval '1 day'`,[owner]);
    if (rows[0].total >= 100 || rows[0].personal >= 20 || rows[0].recent >= 2) throw new AppError(429,"Application upload limit reached.","application_rate_limit");
    await client.query("INSERT INTO uploads(id,owner_id,object_path,size,content_type) VALUES($1,$2,$3,$4,$5)",[id,owner,id,size,contentType]);
    await client.query("COMMIT");
  } catch(e) {await client.query("ROLLBACK");throw e;} finally {client.release();}
  return {id,uploadURL:await uploadURL(id)};
}
export async function transcribe(id: string, owner: string) {
  const {rows} = await pool.query("SELECT * FROM uploads WHERE id=$1 AND owner_id=$2",[id,owner]);
  const upload = rows[0];
  if (!upload) throw new AppError(404,"Image not found.");
  if (upload.transcription) return TranscribeImageResponse.parse(upload.transcription);
  const client = await pool.connect();
  try {
    // Cross-process lock prevents charging twice for simultaneous transcription.
    const {rows:locked} = await client.query("SELECT pg_try_advisory_lock(hashtext($1)) AS locked",[`transcribe:${id}`]);
    if (!locked[0].locked) throw new AppError(409,"Transcription is already in progress.");
    const current = (await client.query("SELECT transcription FROM uploads WHERE id=$1",[id])).rows[0];
    if (current.transcription) return TranscribeImageResponse.parse(current.transcription);
    const image = await loadValidatedImage(id,upload.size,upload.content_type);
    const model = process.env.OPENROUTER_VISION_MODEL || reviewModel();
    const request = await reserveInference(owner,"transcription",model);
    try {
      const result = await requestStructured(TRANSCRIPTION_PROMPT,{instruction:"Transcribe only; confirmation is required."},model,image,
        zodToJsonSchema(TranscribeImageResponse.strict(),{target:"openApi3"}));
      const parsed = TranscribeImageResponse.strict().parse(result.output);
      await pool.query("UPDATE uploads SET transcription=$2 WHERE id=$1",[id,JSON.stringify(parsed)]);
      await finishInference(request,result);
      return parsed;
    } catch(e) {await failInference(request,e);throw e instanceof AppError ? e : new AppError(503,"Transcription unavailable: invalid output. You can type or paste the problem.","invalid_output");}
  } finally {await client.query("SELECT pg_advisory_unlock(hashtext($1))",[`transcribe:${id}`]);client.release();}
}
export async function confirmSubmission(owner: string, text: string, uploadId?: string) {
  if (uploadId) {
    const {rows} = await pool.query("SELECT transcription FROM uploads WHERE id=$1 AND owner_id=$2",[uploadId,owner]);
    if (!rows[0]?.transcription) throw new AppError(400,"Confirm a completed transcription or remove the image and use text.");
  }
  const id = randomUUID();
  await pool.query("INSERT INTO submissions(id,owner_id,text,upload_id) VALUES($1,$2,$3,$4)",[id,owner,text,uploadId ?? null]);
  const {rows} = await pool.query(`SELECT id,data->>'title' title FROM problems
    WHERE (shared OR owner_id=$1) AND text_hash=$2 ORDER BY created_at,id LIMIT 5`,[owner,textHash(text)]);
  return {id,text,duplicates:rows};
}
export async function generate(id: string, owner: string) {
  const client = await pool.connect();
  try {
    const {rows:lock} = await client.query("SELECT pg_try_advisory_lock(hashtext($1)) locked",[`generate:${id}`]);
    if (!lock[0].locked) throw new AppError(409,"Solution generation is in progress.");
    const {rows} = await client.query("SELECT * FROM submissions WHERE id=$1 AND owner_id=$2",[id,owner]);
    const submission = rows[0];
    if (!submission) throw new AppError(404,"Confirmed problem not found.");
    if (submission.problem_id) return presentProblem(await visibleProblem(submission.problem_id,owner),owner);
    const request = await reserveInference(owner,"solution");
    try {
      const result = await requestStructured(`${SOLUTION_PROMPT}\nTaxonomy: ${TAXONOMY.join(", ")}`,{confirmed_problem:submission.text},
        reviewModel(),undefined,zodToJsonSchema(solutionSchema,{target:"openApi3"}));
      const s = solutionSchema.parse(result.output);
      const problemId = randomUUID();
      const data = {id:problemId,title:s.title,subject:s.subject,text:submission.text,tags:[...new Set(s.tags)],assumptions:s.assumptions,
        steps:s.steps,finalAnswer:s.final_answer,checked:false,exampleExplanation:"",uncertainty:s.uncertainty,uncertaintyReason:s.uncertainty_reason};
      await client.query("BEGIN");
      await client.query("INSERT INTO problems(id,owner_id,shared,data,text_hash) VALUES($1,$2,false,$3,$4)",[problemId,owner,JSON.stringify(data),textHash(submission.text)]);
      await client.query("UPDATE submissions SET problem_id=$2,state='generated' WHERE id=$1",[id,problemId]);
      await client.query("COMMIT");
      await finishInference(request,result);
      return presentProblem(await visibleProblem(problemId,owner),owner);
    } catch(e) {
      await client.query("ROLLBACK");
      await failInference(request,e);
      throw e instanceof AppError ? e : new AppError(503,"Solution unavailable: invalid output. Confirmed text is saved; no solution was accepted.","invalid_output");
    }
  } finally {await client.query("SELECT pg_advisory_unlock(hashtext($1))",[`generate:${id}`]);client.release();}
}
