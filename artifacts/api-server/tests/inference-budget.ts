import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { assertInferenceBudget } from "../src/lib/inference-budget";
import { AppError } from "../src/lib/openrouter";

async function main() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Transaction-local fixture table shadows real data. Nothing persists and
    // no real learner records, provider calls, or limit resets are involved.
    await client.query(`CREATE TEMP TABLE inference_requests
      (author_id text,created_at timestamptz,cache_hit boolean,status text) ON COMMIT DROP`);
    const add = async (author: string, ago: string, cache = false, count = 1) =>
      client.query(`INSERT INTO inference_requests SELECT $1,now()-$2::interval,$3,'failed'
        FROM generate_series(1,$4::int)`,[author,ago,cache,count]);
    const blocked = async (scope: string, seconds: number) => {
      await assert.rejects(assertInferenceBudget(client,"learner"),e => {
        assert.ok(e instanceof AppError);
        assert.equal(e.status,429);
        assert.equal(e.classification,"application_rate_limit");
        assert.equal(e.diagnostics.retryAfter,String(seconds));
        assert.ok((e.diagnostics.limitScopes as string[]).includes(scope));
        assert.ok(e.message.includes(e.diagnostics.retryAt as string));
        assert.ok(e.message.includes("Your draft remains saved"));
        return true;
      });
    };
    await add("learner","2 days",false,100);
    await add("learner","1 second",true,100);
    await assertInferenceBudget(client,"learner"); // Expired and cache hits exempt.
    await add("learner","10 seconds");
    await add("learner","40 seconds");
    await blocked("per-user rolling minute",20); // Failed attempts still count.
    await client.query("TRUNCATE inference_requests");
    await add("learner","3 hours",false,20);
    await blocked("per-user rolling 24 hours",21*3600);
    await add("learner","2 hours");
    await blocked("per-user rolling 24 hours",21*3600); // Must expire two, not one.
    await client.query("TRUNCATE inference_requests");
    await add("other","1 hour",false,100);
    await blocked("application-wide rolling 24 hours",23*3600);
    await add("learner","10 seconds",false,2);
    await blocked("application-wide rolling 24 hours",23*3600); // Latest of all scopes.
    process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE = "1";
    process.env.HARNESS_HOST = "127.0.0.1";
    process.env.NODE_ENV = "development";
    await assertInferenceBudget(client,"learner");
    process.env.HARNESS_HOST = "0.0.0.0";
    await blocked("application-wide rolling 24 hours",23*3600);
    process.env.HARNESS_HOST = "127.0.0.1";
    process.env.NODE_ENV = "production";
    await blocked("application-wide rolling 24 hours",23*3600);
    console.info("PASS rolling limits, cache exemptions, failed-attempt counting, and the localhost development override");
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
}
main().catch(() => { console.error("FAIL inference budget regression checks"); process.exitCode=1; });
