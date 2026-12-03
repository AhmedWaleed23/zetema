import { pool } from "@workspace/db";
import { textHash } from "./problem-service";
import { REVIEWED_PROBLEMS, REVIEWED_PLANS } from "./tutor/reviewed";
import { storeSharedPlan } from "./tutor/plan";
import { logger } from "./logger";

// Prepared demo content supplied by the owner, never represented as learner activity.
const examples = [
  {
    id: "disappearing-solution", title: "A disappearing solution", subject: "maths",
    text: "Solve x² = x over the real numbers.",
    tags: ["algebra", "equations", "factorization", "domain-restrictions"],
    assumptions: ["x is a real number."],
    steps: [
      { index: 1, expression_or_code: "x² − x = 0", action: "Move x to the left-hand side." },
      { index: 2, expression_or_code: "x(x − 1) = 0", action: "Factor out x." },
      { index: 3, expression_or_code: "x = 0 or x − 1 = 0", action: "Apply the zero-product principle." },
      { index: 4, expression_or_code: "x = 0 or x = 1", action: "Solve each factor." },
    ], finalAnswer: "{0, 1}",
    exampleExplanation: "We move x to the left so the equation equals zero, then factor out the common x. A product of real numbers is zero only if at least one factor is zero, so either x is zero or x minus one is zero. That gives zero and one. We avoid dividing by x because x could be zero, and dividing would lose that solution. Substituting either answer into the original equation confirms it works.",
  },
  {
    id: "stationary-point", title: "Classify a stationary point", subject: "maths",
    text: "Find and classify the stationary point of f(x,y) = x² − y² on ℝ².",
    tags: ["multivariable-calculus", "partial-derivatives", "stationary-points", "saddle-points"],
    assumptions: ["The domain is all of ℝ²."],
    steps: [
      { index: 1, expression_or_code: "fₓ = 2x; fᵧ = −2y", action: "Compute the first partial derivatives." },
      { index: 2, expression_or_code: "2x = 0; −2y = 0 ⇒ (0,0)", action: "Set both derivatives to zero." },
      { index: 3, expression_or_code: "fₓₓ = 2; fᵧᵧ = −2; fₓᵧ = 0", action: "Compute the second partial derivatives." },
      { index: 4, expression_or_code: "D = 2(−2) − 0² = −4 < 0", action: "Evaluate the Hessian determinant." },
      { index: 5, expression_or_code: "Saddle point at (0,0); f(0,0) = 0", action: "Classify the stationary point." },
    ], finalAnswer: "Saddle at (0,0), with D = −4.",
    exampleExplanation: "Setting both first partial derivatives to zero identifies the stationary point. This does not by itself make the point a maximum or minimum. The negative Hessian determinant classifies it as a saddle. We can also see why: along y = 0 the function is positive near the origin, while along x = 0 it is negative. Every neighborhood therefore has values on both sides of zero.",
  },
  {
    id: "recursive-accumulation", title: "Recursive accumulation", subject: "programming",
    text: "Explain the return value of total(4), including how the recursion terminates, for this Python function:\n\ndef total(n):\n    if n == 0:\n        return 0\n    return n + total(n - 1)",
    tags: ["python", "recursion", "base-case", "call-stack"],
    assumptions: ["n is a nonnegative integer."],
    steps: [
      { index: 1, expression_or_code: "total(4) = 4 + total(3)", action: "Expand the first recursive call." },
      { index: 2, expression_or_code: "= 4 + 3 + total(2)", action: "Expand total(3)." },
      { index: 3, expression_or_code: "= 4 + 3 + 2 + total(1)", action: "Expand total(2)." },
      { index: 4, expression_or_code: "= 4 + 3 + 2 + 1 + total(0)", action: "Reach the base case." },
      { index: 5, expression_or_code: "total(0) = 0; 4 + 3 + 2 + 1 + 0 = 10", action: "Return zero and complete the pending additions." },
    ], finalAnswer: "total(4) = 10",
    exampleExplanation: "Each call keeps its current n waiting to be added and asks the next call for the sum below it. Since n drops by one from four, it reaches zero. That call returns zero without making another call, so the recursion stops. The waiting calls then finish their additions from the inside outward, producing ten. The function sums the integers from one through n for nonnegative integer inputs.",
  },
];
export async function seedExamples() {
  for (const example of [...examples, ...REVIEWED_PROBLEMS]) {
    await pool.query("INSERT INTO problems(id,data,shared,text_hash) VALUES($1,$2,true,$3) ON CONFLICT(id) DO UPDATE SET shared=true,text_hash=EXCLUDED.text_hash WHERE problems.owner_id IS NULL",
      [example.id, JSON.stringify({ ...example, checked: true }),textHash(example.text)]);
  }
  // Verify and store reviewed plans during startup (while Cloud Run startup CPU boost is active).
  // Once stored with referenceOk=true, subsequent cold starts return in a few milliseconds.
  for (const { text, plan } of REVIEWED_PLANS) {
    try {
      await storeSharedPlan(text, plan);
    } catch (error) {
      logger.warn({ stage: "seed_plans", error: (error as Error).message }, "reviewed plan was not stored");
    }
  }
}
