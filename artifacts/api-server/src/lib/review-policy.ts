import { z } from "zod";

export const RUBRIC_VERSION = "whole-solution-v1";
const score = z.number().int().min(0).max(5);
const short = z.string().max(2000);
export const reviewerSchema = z.object({
  correctness: score, reasoning: score, clarity: score,
  material_errors: z.array(z.object({ quote: short.min(1), issue: short, suggestion: short }).strict()).max(15),
  strengths: z.array(short).max(15),
  improvements: z.array(short).max(15),
  evidence: z.array(z.object({
    quote: short.min(1), criterion: z.enum(["correctness", "reasoning", "clarity"]), comment: short,
  }).strict()).min(1).max(20),
  uncertainty: z.boolean(), uncertainty_reason: short, reference_issue: z.boolean(),
}).strict();
export type ReviewerResult = z.infer<typeof reviewerSchema>;
// NFC, not NFKC: never fold superscripts, mathematical alphabets, operators,
// LaTeX commands, punctuation, or zero-width characters into different tokens.
export function normalizeQuote(text: string) {
  return text.normalize("NFC").replace(/[ \t\r\n\f\v\u00a0\u2028\u2029]+/g, " ").trim();
}
export class QuoteValidationError extends Error {
  constructor(public paths: string[]) { super("Reviewer returned an unverifiable quotation."); }
}
export function invalidQuotePaths(result: ReviewerResult, content: string, maxQuoteLength = 2000) {
  const original = normalizeQuote(content);
  return (["material_errors", "evidence"] as const).flatMap(field =>
    result[field].flatMap((item, index) => {
      const quote = normalizeQuote(item.quote);
      return quote && item.quote.length <= maxQuoteLength && original.includes(quote) ? [] : [`${field}.${index}.quote`];
    }));
}
// Repairs cannot upgrade a score, remove a material error, or change an abstention.
export function sameAssessmentExceptQuotes(a: ReviewerResult, b: ReviewerResult) {
  const omitQuotes = (r: ReviewerResult) => ({
    ...r, material_errors: r.material_errors.map(({ quote: _, ...rest }) => rest),
    evidence: r.evidence.map(({ quote: _, ...rest }) => rest),
  });
  return JSON.stringify(omitQuotes(a)) === JSON.stringify(omitQuotes(b));
}
export function assessReview(raw: unknown, content: string, model: string, maxQuoteLength = 2000) {
  const result = reviewerSchema.parse(raw);
  const paths = invalidQuotePaths(result, content, maxQuoteLength);
  if (paths.length) throw new QuoteValidationError(paths);
  return {
    ...result,
    combined: Math.round(100 * (0.5 * result.correctness + 0.3 * result.reasoning + 0.2 * result.clarity) / 5),
    model, rubricVersion: RUBRIC_VERSION,
  };
}
export function eligible(review: ReturnType<typeof assessReview>, flagged: boolean) {
  return review.correctness >= 4 && review.combined >= 75 &&
    review.material_errors.length === 0 && !review.uncertainty && !review.reference_issue && !flagged;
}
