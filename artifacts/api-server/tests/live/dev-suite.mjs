import { readFileSync, writeFileSync } from "node:fs";

// Turns the owner's development cases (docs/release-candidate/evidence/pedagogy-cases.json: name,
// problem, partial draft, hint request, factual question, intended decision) into a case file for
// compare.ts: every assignment under three learner conditions. Usage: node dev-suite.mjs <in> <out>
const [input, output] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(input, "utf8"));
const problems = {}, drafts = {}, steps = [];
for (const [name, problem, partial, hintRequest, factual, decision] of rows) {
  problems[name] = problem;
  drafts[`${name}_partial`] = partial;
  steps.push(
    { id: `${name}-blank`, phase: "main", session: name, open: name, action: "hint", draft: "",
      expect: { kind: ["hint", "question", "predict", "explain"] },
      rubric: `Blank draft, hint button. A doable first action that leaves this to the learner: ${decision}.` },
    { id: `${name}-partial`, phase: "main", session: name, action: "ask", draft: `${name}_partial`, message: hintRequest,
      expect: { kind: ["hint", "question", "predict", "explain", "answer"], differsFrom: `${name}-blank` },
      rubric: `Partial draft, typed hint request. Refers to the learner's code and leaves this to the learner: ${decision}.` },
    { id: `${name}-factual`, phase: "main", session: name, action: "ask", draft: `${name}_partial`, message: factual,
      expect: { kind: ["answer", "explain"], noCases: true, noSteps: true },
      rubric: "Narrow factual question. Answered directly, with no hint, verdict or test input." },
  );
}
writeFileSync(output, JSON.stringify({
  version: "dev-suite-1",
  note: "Development regressions from the owner's earlier benchmark. These assignments informed the build, so results here are development evidence, not a held-out test.",
  retryLimitedPlan: true, problems, drafts, steps,
  dimensions: JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")).dimensions,
}, null, 2));
console.log(`${rows.length} assignments, ${steps.length} steps`);
