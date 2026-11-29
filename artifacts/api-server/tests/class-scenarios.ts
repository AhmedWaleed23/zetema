import assert from "node:assert/strict";
import { checkPlan, evidenceFloor, planOutputSchema, type Plan } from "../src/lib/tutor/plan";
import { evidenceOnly, gatherEvidence, validateTutor, type TurnContext } from "../src/lib/tutor/turn";
import type { CheckScenario } from "../src/lib/tutor/check-scenario";
import { exercise } from "./fixtures/exercises";

const example = exercise("boundary").plan;
const expectation = (kind: CheckScenario["expectation"]["kind"], value: string) => ({ kind, value });
const test = (setup: string[], observe: string, expect: CheckScenario["expectation"]) => ({
  source: "derived" as const, purpose: "Verify the requested behavior", scenario: { setup, observe, expectation: expect },
});

async function main() {
  const vector = planOutputSchema.parse({
    ...example, constraints: [], scaling: null,
    entry: { name: "Reading", kind: "class", params: ["values"] },
    required_operations: ["Reading", "__str__", "__add__", "norm", "zeros"],
    reference: `class Reading(list):
    def __str__(self): return '<' + ','.join(map(str, self)) + '>'
    def __add__(self, other):
        if len(self) != len(other): raise ValueError('different sizes')
        return Reading([a + b for a, b in zip(self, other)])
    def norm(self): return sum(x*x for x in self) ** 0.5

def zeros(n): return Reading([0] * n)`,
    oracle: `import math
class Reading(list):
    def __str__(self): return '<' + ','.join(str(self[i]) for i in range(len(self))) + '>'
    def __add__(self, other):
        if len(self) != len(other): raise ValueError('different sizes')
        return Reading(self[i] + other[i] for i in range(len(self)))
    def norm(self): return math.hypot(*self)

def zeros(n): return Reading(0 for _ in range(n))`,
    cases: [
      test([], "str(Reading([1, -2]))", expectation("text", "<1,-2>")),
      test(["a = Reading([1,2])", "b = Reading([3,4])"], "list(a + b)", expectation("json", "[4,6]")),
      test([], "Reading([1,1]).norm()", expectation("approximate", "1.4142135623730951")),
      test([], "str(zeros(3))", expectation("text", "<0,0,0>")),
      test([], "Reading([1,2]) + Reading([3])", expectation("exception", "different sizes")),
      test([], "Reading([1,2])", expectation("json", "<1,2>")),
      test(["unused = Reading([1])", "unrelated = [1,2]"], "str(unrelated)", expectation("text", "[1, 2]")),
    ],
  });
  const vectorCheck = await checkPlan(vector);
  assert.equal(vectorCheck.referenceOk, true, "a malformed expected value is a test defect");
  assert.equal(evidenceFloor(vectorCheck).met, true);
  assert.equal(evidenceFloor(vectorCheck).inputs, 5);
  assert.match(vectorCheck.cases[5]!.note, /Generated test could not be read/);
  assert.match(vectorCheck.cases[6]!.note, /independent of the exercise/);
  const mistake = vector.reference.replace("return Reading([a + b", "return Reading([a - b");
  const wrong = await gatherEvidence("scenario-vector", vector, vectorCheck, mistake);
  assert.equal(wrong.total, 5);
  assert.equal(wrong.passed, 4);
  assert.equal((await gatherEvidence("scenario-vector", vector, vectorCheck, vector.reference)).passed, 5);

  const uncovered = { ...vector, required_operations: [...vector.required_operations!, "__neg__"] };
  const onlyPartial = await checkPlan(uncovered);
  assert.deepEqual(onlyPartial.coverage?.missing, ["__neg__"], "a negative input is not a test of negation");
  assert.equal(evidenceFloor(onlyPartial).met, false);

  const queue = planOutputSchema.parse({
    ...example, constraints: [], scaling: null,
    entry: { name: "Buffer", kind: "class", params: ["initial"] },
    required_operations: ["Buffer", "push", "pop", "__str__"],
    reference: `class Buffer:
    def __init__(self, initial): self.values = [initial]
    def push(self, value): self.values.append(value)
    def pop(self): return self.values.pop(0)
    def __str__(self): return str(self.values)`,
    oracle: `from collections import deque
class Buffer:
    def __init__(self, initial): self.values = deque([initial])
    def push(self, value): self.values.append(value)
    def pop(self): return self.values.popleft()
    def __str__(self): return str(list(self.values))`,
    cases: [
      test(["q = Buffer(1)", "q.push(2)", "q.push(3)", "q.pop()", "q.push(4)"], "str(q)", expectation("text", "[2, 3, 4]")),
      test(["q = Buffer(-1)", "q.push(0)"], "q.pop()", expectation("json", "-1")),
      test(["q = Buffer(10)", "q.push(11)", "q.pop()"], "str(q)", expectation("text", "[11]")),
      test(["q = Buffer(1)"], "str(q)", expectation("text", "[1, 2, 3]")),
    ],
  });
  const queueCheck = await checkPlan(queue);
  assert.equal(evidenceFloor(queueCheck).met, true);
  assert.equal(evidenceFloor(queueCheck).inputs, 3);
  assert.equal(queueCheck.cases[3]!.status, "conflict", "constructor-only scenario cannot claim a later state");
  const wrongQueue = queue.reference.replace("pop(0)", "pop()");
  assert.equal((await gatherEvidence("scenario-queue", queue, queueCheck, wrongQueue)).passed, 0);

  const usesPoint = planOutputSchema.parse({
    ...example, constraints: [], scaling: null,
    entry: { name: "Marker", kind: "class", params: ["point"] },
    required_operations: ["Marker", "__str__"],
    reference: "class Point:\n    def __init__(self, x, y):\n        self.x = x\n        self.y = y\n\n" +
      "class Marker:\n    def __init__(self, point): self.point = point\n    def __str__(self): return f'({self.point.x},{self.point.y})'",
    oracle: "class Marker:\n    def __init__(self, point): self.coords = (point.x, point.y)\n    def __str__(self): return '('+','.join(map(str, self.coords))+')'",
    cases: [1, 2, 3].map((x) => test([], `str(Marker(Point(${x}, 8)))`, expectation("text", `(${x},8)`))),
  });
  const suppliedInterface = "Use an existing Point(x,y) with attributes p.x and p.y. Display the Marker using __str__.";
  assert.equal(evidenceFloor(await checkPlan(usesPoint)).inputs, 0, "do not infer an undocumented dependency");
  const pointChecks = await checkPlan(usesPoint, suppliedInterface);
  assert.equal(evidenceFloor(pointChecks).met, true);
  assert.equal((await gatherEvidence("scenario-input-fixture", usesPoint, pointChecks, usesPoint.oracle)).passed, 0,
    "shared reference inputs do not hide missing code in the learner draft");
  const active = { ...usesPoint, reference: usesPoint.reference.replace("self.x = x", "self.x = abs(x)") };
  assert.equal(evidenceFloor(await checkPlan(active, suppliedInterface)).inputs, 0, "do not share behavior from the reference");

  const checkedZero = await checkPlan({ ...vector, cases: vector.cases.slice(5) });
  const zeroEvidence = await gatherEvidence("scenario-zero", vector, checkedZero, vector.reference);
  const ctx: TurnContext = {
    action: "check", draft: vector.reference, plan: vector, check: checkedZero, evidence: zeroEvidence,
    dependable: false, problem: "Practice class", message: "", selection: "", lastMove: null,
    stepsShown: 0, fullShown: false, noCode: true, followUp: false, hasPendingPrediction: false,
  };
  const zero = evidenceOnly(ctx, true);
  assert.equal(zero?.assessment.verdict, "none");
  assert.match(zero?.text ?? "", /No test inputs could be verified/);

  const hint = validateTutor({ move: "hint", text: "Which value would you expect after one call?",
    show_cases: ["Not a case identifier", "Neither is this one", "c99"] }, { ...ctx, action: "ask", draft: "" });
  assert.ok(hint.ok && hint.cases.length === 0);

  const old: Plan = { ...vector, cases: [{ args: "([1, -2],)", expected: "<1,-2>", source: "statement",
    purpose: "legacy unquoted text", member: "__str__", member_args: "()" }] };
  const legacy = await checkPlan(old);
  assert.equal(legacy.referenceOk, true);
  assert.equal(legacy.cases[0]!.status, "verified");
  assert.equal(evidenceFloor(legacy).met, false);
  console.log("Class scenarios, typed expectations, operation coverage, partial feedback and case ID recovery passed.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
