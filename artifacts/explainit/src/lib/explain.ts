import type { ExplanationState } from "@workspace/api-client-react";

export const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export function errStatus(err: unknown): number | undefined {
  if (err && typeof err === "object" && "status" in err) {
    const s = (err as { status: unknown }).status;
    return typeof s === "number" ? s : undefined;
  }
  return undefined;
}

export function errMessage(err: unknown, fallback = "Something went wrong."): string {
  if (err && typeof err === "object" && "data" in err) {
    const d = (err as { data: unknown }).data;
    if (d && typeof d === "object") {
      const o = d as Record<string, unknown>;
      if (typeof o.message === "string") return o.message;
      if (typeof o.error === "string") return o.error;
    }
  }
  return fallback;
}

export const stateMeta: Record<ExplanationState, { label: string; tone: "neutral" | "info" | "warn" | "success"; hint: string }> = {
  draft: { label: "Private draft", tone: "neutral", hint: "Only you can see this. Request a review when it covers the whole solution." },
  reviewing: { label: "Reviewing", tone: "info", hint: "The reviewer is reading your saved text." },
  revision_needed: { label: "Revision needed", tone: "warn", hint: "Not eligible yet. Use the feedback, edit, save, and review again." },
  review_uncertain: { label: "Review uncertain", tone: "warn", hint: "The reviewer completed an assessment but abstained or flagged the reference solution, so this stays private." },
  review_unavailable: { label: "Review unavailable", tone: "warn", hint: "No assessment was made. The reviewer could not run, so nothing was scored. Your draft is saved; retry review when you choose." },
  eligible: { label: "Ready to publish", tone: "success", hint: "Passed the review gate. Nothing is shared until you choose Publish." },
  published: { label: "Published", tone: "success", hint: "Visible to signed-in learners on this problem." },
};

export const toneClass = {
  neutral: "bg-muted text-muted-foreground border-border",
  info: "bg-accent text-accent-foreground border-primary/20",
  warn: "bg-warn-soft text-warn border-warn",
  success: "bg-success-soft text-success border-success",
};

export function formatDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function failureText(f: { classification: string; message: string; retryAfter?: string | null } | null | undefined): string | null {
  if (!f) return null;
  if (f.classification === "invalid_output") return "The reviewer returned unusable feedback. Your draft is saved. Please try again.";
  let t = f.message || f.classification;
  if (f.retryAfter && !t.includes("Retry after")) {
    if (/^\d+$/.test(f.retryAfter)) t += ` Retry after ${f.retryAfter} seconds.`;
    else { const d = formatDate(f.retryAfter); t += d ? ` You can retry after ${d}.` : ""; }
  }
  return t;
}

export function invalidateAll(qc: { invalidateQueries: (o: { queryKey: readonly unknown[] }) => unknown }, keys: ReadonlyArray<readonly unknown[]>) {
  keys.forEach((k) => qc.invalidateQueries({ queryKey: k }));
}

export type FailureView = { classification: string; message: string; retryAfter?: string | null; category?: string };

export function errFailure(err: unknown, fallback: string): FailureView {
  const d = err && typeof err === "object" && "data" in err && err.data && typeof err.data === "object" ? err.data as Record<string, unknown> : {};
  return { classification: typeof d.classification === "string" ? d.classification : "unknown", message: errMessage(err, fallback),
    category: typeof d.category === "string" ? d.category : "unknown" };
}

// What the learner is told when a legacy review did not produce feedback. Wording is tied to
// the known category only; an unidentified cause is reported as unidentified.
export function failureCopy(f: FailureView): { title: string; body: string } {
  const wait = f.retryAfter && /^\d+$/.test(f.retryAfter) ? ` You can retry in about ${f.retryAfter} seconds.` : "";
  switch (f.category) {
    case "invalid_feedback": return { title: "The reviewer's feedback could not be used",
      body: "The reviewer replied, but its feedback failed this app's checks, so it was discarded. This says nothing about whether your explanation is right. No score or approval was recorded." };
    case "provider_limit": return { title: "The reviewer is temporarily limited", body: `The AI provider is limiting requests right now, so no review took place.${wait}` };
    case "app_limit": return { title: "This app's review limit was reached", body: f.message };
    case "provider_unavailable": return { title: "The reviewer could not be reached", body: "No review took place. This is a problem with the reviewer, not with your explanation." };
    default: return { title: "Review unavailable", body: "No review took place, for a reason that was not identified." };
  }
}
