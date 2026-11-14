import assert from "node:assert/strict";
import { checkSolutionSet, isMathematicalSubmission, type SolutionSetFeedback } from "../demo/src/solution-set";

const cases: [string, SolutionSetFeedback["status"]][] = [
  ["0,3", "correct"], ["{3, 0}", "correct"], ["{ 0 , 3 }", "correct"],
  ["x = 0 or x = 3", "correct"], ["{ x = 3, x = 0 }", "correct"],
  ["x ∈ {0, 3}", "correct"], ["x = {3, 0}", "correct"], ["x in {3,0}", "correct"],
  ["3 and 0", "correct"], ["3; 0", "correct"], ["0 ∨ 3", "correct"],
  ["-0, +3", "correct"], ["−0, 3.00", "correct"], [".0, 6/2", "correct"],
  ["0/3, -6/-2", "correct"], ["0,0,3", "correct"],
  ["3", "incomplete"], ["{0}", "incomplete"], ["x = 3", "incomplete"],
  ["0, 3, 4", "incorrect"], ["0, -3", "incorrect"], ["2", "incorrect"],
  ["0, 3.0000000000000001", "incorrect"],
  ["0, 2.9999999999999999", "incorrect"], ["0, 30000000000000001/10000000000000000", "incorrect"],
  ["", "empty"], ["   ", "empty"],
  ["x(x-3)=0", "unsupported"], ["I divided by x", "unsupported"],
  ["[0,3]", "unsupported"], ["(0,3)", "unsupported"], ["{0, 3", "unsupported"],
  ["0,3}", "unsupported"], ["{}", "unsupported"], ["0,3,", "unsupported"],
  ["0,,3", "unsupported"], ["0 3", "unsupported"], ["0, 1+2", "unsupported"],
  ["0, 3/0", "unsupported"], ["0, Infinity", "unsupported"], ["0, NaN", "unsupported"],
  ["0, 3e0", "unsupported"], ["<script>alert(1)</script>", "unsupported"],
  ["0," + "3".repeat(256), "unsupported"],
];

for (const [input, status] of cases) {
  assert.equal(checkSolutionSet(input, [0, 3]).status, status, JSON.stringify(input));
}
assert.equal(checkSolutionSet("4, 0", [0, 4]).status, "correct");
assert.equal(checkSolutionSet("0, 3", [0, 4]).status, "incorrect", "Independent problem uses its own key");
assert.equal(checkSolutionSet("4", [0, 4]).status, "incomplete");
assert.equal(checkSolutionSet("0, −2", [0, -2]).status, "correct");
assert.equal(checkSolutionSet("0,2", [0, -2]).status, "incorrect");

const missing = checkSolutionSet("3", [0, 3]);
assert.match(missing.message, /missing/);
assert.doesNotMatch(missing.message, /divid|cancel/i, "Missing roots do not establish a method");
assert.equal(isMathematicalSubmission(missing), true, "A partial numeric set can be submitted independently");
assert.equal(isMathematicalSubmission(checkSolutionSet("0, 3", [0, 4])), true, "A wrong numeric set can be submitted independently");
assert.equal(isMathematicalSubmission(checkSolutionSet("x²=4x", [0, 4])), false, "Unsupported notation must not reveal assessment feedback");
assert.equal(isMathematicalSubmission(checkSolutionSet("", [0, 4])), false, "Empty input must not reveal assessment feedback");

console.info(`PASS ${cases.length + 5} exact solution-set cases; independent key; neutral missing-root feedback; submission boundary`);
