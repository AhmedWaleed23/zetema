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
export function assessReview(raw: unknown, content: string, model: string) {
  const result = reviewerSchema.parse(raw);
  if ([...result.material_errors, ...result.evidence].some(item => !content.includes(item.quote))) {
    throw new Error("Reviewer returned an unverifiable quotation.");
  }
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
