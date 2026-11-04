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
