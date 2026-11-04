import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { AppError, reviewModel } from "./openrouter";

// One SQL lock shared with explanation reviews; reserve before contacting the provider.
export async function reserveInference(authorId: string, kind: string, model = reviewModel()) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('explainit-review-budget'))");
    const { rows } = await client.query(`SELECT count(*)::int total,
      count(*) FILTER (WHERE author_id=$1)::int personal,
      count(*) FILTER (WHERE author_id=$1 AND created_at>now()-interval '1 minute')::int recent
      FROM inference_requests WHERE created_at>now()-interval '1 day' AND NOT cache_hit`, [authorId]);
    if (rows[0].total >= 100 || rows[0].personal >= 20 || rows[0].recent >= 2) {
      throw new AppError(429, "Application AI limit reached (2/minute, 20/day per account; 100/day globally). Saved work is retained.", "application_rate_limit");
    }
    const id = randomUUID();
    await client.query("INSERT INTO inference_requests(id,author_id,status,model,kind) VALUES($1,$2,'pending',$3,$4)", [id,authorId,model,kind]);
    await client.query("COMMIT");
    return id;
  } catch (e) { await client.query("ROLLBACK"); throw e; }
  finally { client.release(); }
}
export async function finishInference(id: string, result: { model: string; usage: unknown }) {
  await pool.query("UPDATE inference_requests SET status='success',model=$2,usage=$3 WHERE id=$1", [id,result.model,JSON.stringify(result.usage)]);
}
export async function failInference(id: string, error: unknown) {
  const e = error instanceof AppError ? error : new AppError(503, "Live AI unavailable: invalid output or transport failure.", "invalid_output");
  await pool.query("UPDATE inference_requests SET status='failed',model=COALESCE($3,model),usage=$4,failure=$2 WHERE id=$1",
    [id, JSON.stringify({classification:e.classification,message:e.message,...e.diagnostics}), e.diagnostics.model ?? null, e.diagnostics.usage ? JSON.stringify(e.diagnostics.usage) : null]);
}
