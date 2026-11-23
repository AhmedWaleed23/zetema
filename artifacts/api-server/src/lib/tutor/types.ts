export type Verdict = "supported" | "contradicted" | "violates" | "insufficient" | "uncertain";
export type TargetEvidence = "demonstrated" | "not_demonstrated" | "bypassed" | "unassessed";

// A verified pair of inputs for the learner's own rule. Everything here was computed
// from the rule the learner stated, on inputs the confirmed problem allows.
export type Cases = {
  pass: string | null;
  fail: string;
  got: string;
  gotAliases: string[];
  expected: string;
  trace: string;
};

export type Finding = {
  verdict: Verdict;
  target: string;
  targetEvidence: TargetEvidence;
  // The learner's method restated in plain words; "" when none was recognised.
  reflect: string;
  // The single learner-facing sentence that carries the verdict.
  detail: string;
  cases?: Cases;
  // Shown instead of the generic prediction prompt when the trace needs a specific framing.
  ask?: string;
  // One request for a reason or trace when the outcome is right but the reasoning is not yet shown.
  askReason?: string;
  hint?: string;
  quote: string;
};

export type Step = { show: string; code?: string; why: string; containsAnswer?: boolean };

export type FollowUpNotes = {
  sharedDecision: string;
  surfaceDifference: string;
  solution: string;
  assumptions: string[];
  shortcutCase: string;
  alternatives: string[];
};

export type Task = {
  id: string;
  label: string;
  subject: "programming" | "maths";
  role: "original" | "followup";
  prompt?: string;
  target: string;
  concept: string;
  topics: { match: RegExp; text: string }[];
  foothold: string;
  steps: (form: number) => Step[];
  evaluate: (draft: string, message: string) => Finding;
  // Accepts a bare outcome claim such as "for [-8, -3] it returns 0".
  checkOutcome?: (text: string) => { input: string; claimed: string; expected: string; right: boolean } | null;
  notes?: FollowUpNotes;
};
