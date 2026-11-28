import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { assertInferenceBudget } from "../src/lib/inference-budget";
import { AppError, aiAvailable, paidRoute, requestStructured } from "../src/lib/openrouter";

// Offline check of the opt-in paid test route. The provider is a stub; no request leaves the process.
const PAID = "google/gemini-3.1-flash-lite", FREE = "nvidia/nemotron-3.5-super-vl:free";
const sent: any[] = [];
let freeRemaining = 0;
globalThis.fetch = (async (input: unknown, init?: { body?: unknown }) => {
  const url = String(input);
  if (url.endsWith("/models")) return Response.json({ data: [
    { id: PAID, pricing: { prompt: "0.00000025", completion: "0.0000015" }, supported_parameters: ["response_format", "structured_outputs"], architecture: { input_modalities: ["text", "image"] } },
    { id: FREE, pricing: { prompt: "0", completion: "0" }, supported_parameters: ["response_format", "structured_outputs"], architecture: { input_modalities: ["text", "image"] } },
  ] });
  if (url.endsWith("/key")) return Response.json({ data: { free_model_daily_requests: { remaining: freeRemaining }, limit_remaining: 5 } });
  const body = JSON.parse(String(init?.body));
  sent.push(body);
  return Response.json({ model: body.model, choices: [{ finish_reason: "stop", message: { content: "{\"ok\":true}" } }], usage: { cost: 0.0004 } });
}) as typeof fetch;

const optIn = { EXPLAINIT_PAID_INFERENCE: "1", EXPLAINIT_PAID_MODELS: PAID, EXPLAINIT_PAID_MAX_REQUESTS: "3", EXPLAINIT_PAID_MAX_USD: "0.01" };
const configure = (env: Record<string, string | undefined>) => {
  for (const name of Object.keys(optIn)) delete process.env[name];
  Object.assign(process.env, env);
};
const refused = async (classification: string, work: Promise<unknown>) => assert.rejects(work, e => {
  assert.ok(e instanceof AppError);
  assert.equal(e.classification, classification);
  return true;
});

async function main() {
  process.env.OPENROUTER_API_KEY = "placeholder-not-a-key";
  process.env.OPENROUTER_MODEL = PAID;
  delete process.env.OPENROUTER_VISION_MODEL;

  configure({});
  assert.equal(aiAvailable(), false);
  await refused("model_capability", requestStructured("p", {}));
  for (const missing of Object.keys(optIn)) {
    configure({ ...optIn, [missing]: undefined });
    assert.equal(paidRoute(), null, `${missing} is required`);
    assert.equal(aiAvailable(), false);
  }
  configure({ ...optIn, EXPLAINIT_PAID_MODELS: "some/other-model" });
  assert.equal(aiAvailable(), false);
  await refused("model_capability", requestStructured("p", {}));
  assert.equal(sent.length, 0, "a disabled paid route never reaches the provider");

  // Opted in: the request is sent with the catalog price as its ceiling, and an exhausted
  // free-model quota does not block it.
  configure(optIn);
  assert.equal(aiAvailable(), true);
  const bounded = { type: "object", properties: { items: { type: "array", maxItems: 3, items: { type: "string", maxLength: 5 } } }, required: ["items"] };
  const result = await requestStructured("p", {}, PAID, undefined, bounded);
  assert.equal(result.model, PAID);
  assert.deepEqual(sent[0].response_format.json_schema.schema, { type: "object", properties: { items: { type: "array", items: { type: "string" } } }, required: ["items"] });
  assert.deepEqual(sent[0].provider, { max_price: { prompt: 0.25, completion: 1.5 }, allow_fallbacks: false, require_parameters: true });
  assert.equal(sent[0].model, PAID);

  // A free model keeps its zero price ceiling and its quota check even while the paid route is enabled.
  process.env.OPENROUTER_MODEL = FREE;
  await refused("daily_free_quota", requestStructured("p", {}));
  freeRemaining = 40;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(sent.length, 1);
  process.env.OPENROUTER_MODEL = PAID;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`CREATE TEMP TABLE inference_requests
      (author_id text,created_at timestamptz DEFAULT now(),cache_hit boolean DEFAULT false,status text,model text,usage jsonb) ON COMMIT DROP`);
    const add = (model: string, cost: unknown, count = 1) => client.query(
      "INSERT INTO inference_requests(author_id,status,model,usage) SELECT 'other','success',$1,$2 FROM generate_series(1,$3::int)", [model, JSON.stringify({ cost }), count]);
    process.env.NODE_ENV = "development";
    process.env.HARNESS_HOST = "127.0.0.1";
    process.env.EXPLAINIT_LOCAL_UNCAPPED_INFERENCE = "1";
    await add(FREE, 0, 500);
    await add(PAID, 0.001, 2);
    await add(PAID, "unknown", 0);
    await assertInferenceBudget(client, "learner");
    await add(PAID, 0.001);
    // The local bypass lifts the app's own caps (500 free requests above) but never the paid ceilings.
    await refused("paid_ceiling", assertInferenceBudget(client, "learner"));
    await client.query("DELETE FROM inference_requests WHERE model=$1", [PAID]);
    await add(PAID, 0.0101);
    await refused("paid_ceiling", assertInferenceBudget(client, "learner"));
    await client.query("DELETE FROM inference_requests WHERE model=$1", [PAID]);
    await add(PAID, "unknown", 2);
    await assertInferenceBudget(client, "learner");
    console.info("PASS paid route: off by default, needs opt-in, allowlist and both ceilings; catalog price ceiling sent; free quota cannot block it; ceilings hold under the local bypass");
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
}
main().catch(e => { console.error("FAIL paid route checks", e); process.exitCode = 1; });
