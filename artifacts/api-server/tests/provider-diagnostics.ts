// Read-only account and public capability inspection; never prints key labels or credentials.
async function main() {
  const response = await fetch("https://openrouter.ai/api/v1/key", {
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
    signal: AbortSignal.timeout(10000),
  });
  const { data } = await response.json();
  console.info(JSON.stringify({ status: response.status, freeRequests: data?.free_model_daily_requests,
    limitRemaining: data?.limit_remaining, freeTier: data?.is_free_tier,
    effectiveBudget: data?.effective_budget ? { remaining: data.effective_budget.remaining_usd, resetsAt: data.effective_budget.resets_at } : null }));
  const catalog = await (await fetch("https://openrouter.ai/api/v1/models")).json();
  console.info(JSON.stringify(catalog.data.filter((m: any) =>
    (m.id === process.env.OPENROUTER_MODEL || m.id === "openrouter/free" ||
      (m.id.endsWith(":free") && m.supported_parameters?.includes("response_format"))))
    .map((m: any) => ({ id:m.id, pricing:m.pricing, parameters:m.supported_parameters,
      modalities:m.architecture?.input_modalities })).slice(0, 12)));
}
main().catch(e => { console.error(e.name); process.exitCode = 1; });
