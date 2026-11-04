import { pool } from "@workspace/db";
import { requestReview } from "../src/lib/openrouter";
import { eligible } from "../src/lib/review-policy";

// Explicit owner-run smoke check. This calls only the configured verified-free
// provider. It does not fabricate account activity, approve drafts, or publish.
async function main() {
  const cases = [
    { id: "disappearing-solution", kind: "correct maths", text: null, expectPass: true },
    { id: "disappearing-solution", kind: "essential maths error", text: "Divide both sides by x, leaving x = 1. Therefore one is the only answer.", expectPass: false },
    { id: "recursive-accumulation", kind: "correct programming", text: null, expectPass: true },
  ];
  for (const fixture of cases) {
    const { rows } = await pool.query("SELECT data FROM problems WHERE id=$1", [fixture.id]);
    const p = rows[0]?.data;
    if (!p) throw new Error("Checked problem is missing.");
    const { review, usage } = await requestReview(p.text, {
      title:p.title, subject:p.subject, assumptions:p.assumptions, steps:p.steps, final_answer:p.finalAnswer,
    }, fixture.text ?? p.exampleExplanation);
    const pass = eligible(review, false);
    console.info(JSON.stringify({
      fixture: fixture.kind, model: review.model, correctness:review.correctness,
      reasoning:review.reasoning, clarity:review.clarity, combined:review.combined,
      uncertainty:review.uncertainty, reference_issue:review.reference_issue,
      materialErrors:review.material_errors.length, eligible:pass, expected:fixture.expectPass, usage,
    }));
    if (pass !== fixture.expectPass) throw new Error(`Review did not match expected fixture outcome: ${fixture.kind}`);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
