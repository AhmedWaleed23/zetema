import { REVIEW_PROMPT } from "./prompts";
import { assessReview } from "./review-policy";

export class AppError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function reviewModel() { return process.env.OPENROUTER_MODEL || "openrouter/free"; }
export function aiAvailable() {
  const model = reviewModel();
  return !!process.env.OPENROUTER_API_KEY && (model === "openrouter/free" || model.endsWith(":free"));
}
export async function boundedJson(response: Response, limit = 150_000): Promise<any> {
  const reader = response.body?.getReader();
  if (!reader) throw new AppError(503, "Provider returned an empty response.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) { await reader.cancel(); throw new AppError(503, "Provider response exceeded the safe limit."); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
let checkedModel = "";
let supportsJson = false;
let supportsReasoningControl = false;
let modelCheckedAt = 0;
async function checkFreeModel() {
  const model = reviewModel();
  if (checkedModel === model && Date.now() - modelCheckedAt < 3_600_000) return;
  // Check the current catalog instead of assuming the configured model exists or is free.
  const response = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new AppError(503, "Could not verify free model availability.");
  const catalog = await boundedJson(response, 6_000_000);
  const entry = catalog.data?.find((item: any) => item.id === model);
  if (!entry || Number(entry.pricing?.prompt) !== 0 || Number(entry.pricing?.completion) !== 0) {
    throw new AppError(503, "Configured model is unavailable or is not verified free. Paid inference is disabled.");
  }
  supportsJson = Array.isArray(entry.supported_parameters) && entry.supported_parameters.includes("response_format");
  supportsReasoningControl = Array.isArray(entry.supported_parameters) && entry.supported_parameters.includes("reasoning");
  checkedModel = model; modelCheckedAt = Date.now();
}
export async function requestReview(problem: unknown, solution: unknown, content: string) {
  if (!aiAvailable()) throw new AppError(503, "Review unavailable. Add OPENROUTER_API_KEY in project Secrets and select a free model. Your draft remains saved. Paid AI is disabled.");
  await checkFreeModel();
  const model = reviewModel();
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model,
      max_tokens: 2400,
      temperature: 0,
      // Strict price ceiling on every provider route; no model fallback list.
      provider: { max_price: { prompt: 0, completion: 0 }, allow_fallbacks: false },
      ...(supportsJson ? { response_format: { type: "json_object" } } : {}),
      ...(supportsReasoningControl ? { reasoning: { enabled: false } } : {}),
      messages: [
        { role: "system", content: REVIEW_PROMPT },
        { role: "user", content: JSON.stringify({ untrusted_data: { problem, reference_solution: solution, learner_explanation: content } }) },
      ],
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppError(503, response.status === 429 || response.status === 402
      ? `Free inference quota is unavailable (HTTP ${response.status}). No paid fallback was used. Your draft remains saved.`
      : "Review provider is unavailable. Your draft remains saved. Please try again later.");
  }
  const result = await boundedJson(response);
  const text = result.choices?.[0]?.message?.content;
  if (typeof text !== "string" || result.choices?.[0]?.finish_reason !== "stop" || typeof result.model !== "string") {
    const reason = ["length", "content_filter", "error", "tool_calls"].includes(result.choices?.[0]?.finish_reason)
      ? result.choices[0].finish_reason : "missing output";
    throw new AppError(503, `Review unavailable: incomplete provider output (${reason}). No approval was granted.`);
  }
  const review = assessReview(JSON.parse(text), content, result.model);
  const usage = result.usage ? {
    prompt_tokens: result.usage.prompt_tokens ?? null,
    completion_tokens: result.usage.completion_tokens ?? null,
    total_tokens: result.usage.total_tokens ?? null,
    cost: result.usage.cost ?? "unknown",
  } : { cost: "unknown" };
  return { review, usage };
}
