// One learner-facing reading of the private failure classifications, shared by the
// legacy review screen and the tutor so both describe a failure the same way.
export type FailureCategory = "invalid_feedback" | "provider_limit" | "app_limit" | "provider_unavailable" | "unknown";

export function failureCategory(classification: string | undefined | null): FailureCategory {
  if (classification === "invalid_output") return "invalid_feedback";
  if (classification === "application_rate_limit" || classification === "paid_ceiling") return "app_limit";
  if (["provider_throttled", "daily_free_quota", "rate_limit_unknown", "account_key_limit"].includes(classification ?? "")) return "provider_limit";
  if (["timeout", "transport", "provider_failure", "configuration", "credentials", "account_diagnostic_unavailable", "model_capability",
    "structured_output_incompatible", "token_truncation", "incomplete_output"].includes(classification ?? "")) return "provider_unavailable";
  return "unknown";
}

export function failureNotice(classification: string | undefined | null, retryAfter?: unknown) {
  const wait = typeof retryAfter === "string" && /^\d+$/.test(retryAfter) ? ` You can retry in about ${retryAfter} seconds.` : "";
  if (classification === "paid_ceiling") return "The approved budget for the paid test model is used up, so no request was sent.";
  switch (failureCategory(classification)) {
    case "invalid_feedback": return "The model's reply could not be validated, so it was not shown. This says nothing about your work.";
    case "provider_limit": return `The model provider is limiting requests right now.${wait || " Try again later."}`;
    case "app_limit": return `This app's request limit was reached.${wait || " Try again in a minute."}`;
    case "provider_unavailable": return "The model could not be reached or did not finish. Try again later.";
    default: return "The model did not produce a usable reply, for a reason that was not identified.";
  }
}
