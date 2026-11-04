import { readFileSync } from "node:fs";
import { AppError, requestReview, requestStructured } from "../src/lib/openrouter";
import { eligible } from "../src/lib/review-policy";

// Explicit single owner-authorized free-only smoke check. Source must be
// supplied in an ignored local file; never commit/copy private production text.
// This does not create accounts, change drafts, fabricate activity or publish.
async function main() {
  const sourcePath = process.argv[2];
  if (!sourcePath) throw new Error("Supply a private garden fixture file.");
  const { problem, solution, explanation } = JSON.parse(readFileSync(sourcePath,"utf8"));
  if (typeof explanation !== "string" || !problem || !solution) throw new Error("Invalid garden fixture.");
  let requests = 0;
  let capturedResponses = 0;
  const send: typeof requestStructured = async (...args) => {
    if (++requests > 2) throw new Error("Bounded garden review exceeded one initial request and one repair.");
    const result = await requestStructured(...args);
    capturedResponses++;
    // Raw responses stay in process memory only and undergo the same validator.
    // Do not log content, evidence quotations, prompts or provider raw bodies.
    return result;
  };
  try {
    const { review, usage } = await requestReview(problem,solution,explanation,undefined,send);
    console.info(JSON.stringify({
      verification:"user-supplied garden source; real free-only output",
      model:review.model, correctness:review.correctness, reasoning:review.reasoning,clarity:review.clarity,
      combined:review.combined, eligible:eligible(review,false),
      materialErrors:review.material_errors.length, uncertainty:review.uncertainty,
      referenceIssue:review.reference_issue, requests,capturedResponses,usage,
      expectedDimensions:"30 m width, 60 m length, 1800 m² area",
    }));
    if (!eligible(review,false)) process.exitCode=1;
  } catch (e) {
    console.error(JSON.stringify({
      verification:"garden review unavailable; no approval or publication",
      classification:e instanceof AppError ? e.classification : "verification_failure",
      validationCause:e instanceof AppError ? e.diagnostics.validationCause ?? null : null,
      validationPaths:e instanceof AppError ? e.diagnostics.validationPaths ?? null : null,
      repairFailure:e instanceof AppError ? e.diagnostics.repairFailure ?? null : null,
      requests,capturedResponses,
    }));
    process.exitCode=1;
  }
}
main().catch(() => {console.error("Garden verification setup failed; private details suppressed.");process.exitCode=1;});
