import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { AppError, paidRoute, reviewModel } from "./openrouter";

type BudgetBlock = { scope: string; cap: number; retry_at: Date | string; remaining_seconds: number };
type BudgetClient = { query: (text: string, values: unknown[]) => Promise<{ rows: any[] }> };

function envPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function getRateCaps() {
  return {
    perUserMin: envPositiveInt("EXPLAINIT_RATE_PER_USER_MIN", 2),
    perUserDay: envPositiveInt("EXPLAINIT_RATE_PER_USER_DAY", 20),
    appDay: envPositiveInt("EXPLAINIT_RATE_APP_DAY", 100),
  };
}

// Called inside the existing shared advisory-lock transaction by every AI entry
// point. Nth newest expiry (not just oldest) handles historical over-cap counts.
export async function assertInferenceBudget(client: BudgetClient, authorId: string) {
  // The owner's ceilings for a paid route cover every non-free request this database has recorded.
  // The local bypass below lifts the app's own caps only, never these.
  const paid = paidRoute() ?? paidRoute(process.env.OPENROUTER_VISION_MODEL || reviewModel());
  if (paid) {
    const { rows } = await client.query(`SELECT count(*)::int AS requests,
      COALESCE(sum(CASE WHEN jsonb_typeof(usage->'cost')='number' THEN (usage->>'cost')::numeric ELSE 0 END),0)::float8 AS usd
      FROM inference_requests WHERE NOT cache_hit AND model NOT LIKE '%:free' AND model<>'openrouter/free'`, []);
    if (rows[0].requests >= paid.maxRequests || rows[0].usd >= paid.maxUsd) throw new AppError(429,
      `Paid test ceiling reached (${rows[0].requests} of ${paid.maxRequests} requests, $${rows[0].usd.toFixed(4)} of $${paid.maxUsd}). No request was sent. Your draft remains saved.`,
      "paid_ceiling", { paidRequests: rows[0].requests, paidUsd: rows[0].usd });
  }
  if (process.env.NODE_ENV === "development" && process.env.HARNESS_HOST === "127.0.0.1" &&
    process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE === "1") return;

  const caps = getRateCaps();
  const { rows }: { rows: BudgetBlock[] } = await client.query(`WITH r AS (
    SELECT author_id,created_at FROM inference_requests
    WHERE created_at>now()-interval '1 day' AND NOT cache_hit
  ), blocks AS (
    SELECT 'per-user rolling minute' AS scope,$2::int AS cap,
      (SELECT created_at+interval '1 minute' FROM r WHERE author_id=$1
       AND created_at>now()-interval '1 minute' ORDER BY created_at DESC OFFSET $3::int LIMIT 1) AS retry_at
    UNION ALL SELECT 'per-user rolling 24 hours',$4::int,
      (SELECT created_at+interval '1 day' FROM r WHERE author_id=$1 ORDER BY created_at DESC OFFSET $5::int LIMIT 1)
    UNION ALL SELECT 'application-wide rolling 24 hours',$6::int,
      (SELECT created_at+interval '1 day' FROM r ORDER BY created_at DESC OFFSET $7::int LIMIT 1)
  ) SELECT scope,cap,retry_at,ceil(extract(epoch FROM retry_at-now()))::int AS remaining_seconds
    FROM blocks WHERE retry_at>now() ORDER BY retry_at DESC`, [
    authorId,
    caps.perUserMin,
    caps.perUserMin - 1,
    caps.perUserDay,
    caps.perUserDay - 1,
    caps.appDay,
    caps.appDay - 1,
  ]);
  if (!rows.length) return;
  const retryAt = new Date(rows[0].retry_at).toISOString();
  const retryAfter = String(Math.max(1, rows[0].remaining_seconds));
  throw new AppError(429,
    `Application AI limit reached: ${rows.map(r => `${r.cap} requests (${r.scope})`).join("; ")}. Retry after ${retryAfter} seconds, at ${retryAt} (UTC). Your draft remains saved.`,
    "application_rate_limit", { retryAfter, retryAt, limitScopes: rows.map(r => r.scope) });
}

// One SQL lock shared with explanation reviews; reserve before contacting the provider.
export async function reserveInference(authorId: string, kind: string, model = reviewModel()) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('explainit-review-budget'))");
    await assertInferenceBudget(client, authorId);
    const id = randomUUID();
    await client.query("INSERT INTO inference_requests(id,author_id,status,model,kind) VALUES($1,$2,'pending',$3,$4)", [id,authorId,model,kind]);
    await client.query("COMMIT");
    return id;
  } catch (e) { await client.query("ROLLBACK"); throw e; }
  finally { client.release(); }
}
// Work the learner is not waiting to read (plan repair, a repaired new problem) may wait out the
// per-minute cap once instead of failing. Daily caps and the paid ceilings are never waited on.
export async function reserveInferenceWithin(authorId: string, kind: string, maxWaitMs: number) {
  try { return await reserveInference(authorId, kind); }
  catch (error) {
    const scopes = error instanceof AppError && error.classification === "application_rate_limit"
      ? error.diagnostics.limitScopes as string[] : [];
    const wait = scopes.length && scopes.every((scope) => scope === "per-user rolling minute")
      ? Number((error as AppError).diagnostics.retryAfter) * 1000 : NaN;
    if (!(wait <= maxWaitMs)) throw error;
    await new Promise((resolve) => setTimeout(resolve, wait + 250));
    return reserveInference(authorId, kind);
  }
}
export async function finishInference(id: string, result: { model: string; usage: unknown }) {
  await pool.query("UPDATE inference_requests SET status='success',model=$2,usage=$3 WHERE id=$1", [id,result.model,JSON.stringify(result.usage)]);
}
export async function failInference(id: string, error: unknown) {
  const e = error instanceof AppError ? error : new AppError(503, "Live AI unavailable: invalid output or transport failure.", "invalid_output");
  await pool.query("UPDATE inference_requests SET status='failed',model=COALESCE($3,model),usage=$4,failure=$2 WHERE id=$1",
    [id, JSON.stringify({classification:e.classification,message:e.message,...e.diagnostics}), e.diagnostics.model ?? null, e.diagnostics.usage ? JSON.stringify(e.diagnostics.usage) : null]);
}
