import assert from "node:assert/strict";
import { clampSelection, insertEquation, wrapLatex } from "../src/lib/equation-insert";

assert.equal(wrapLatex(" x^2 ", false), "$x^2$");
assert.equal(wrapLatex("\\frac{1}{2}", true), "$$\\frac{1}{2}$$");

let r = insertEquation("Area is  here", { start: 8, end: 8 }, "\\pi r^2", false, 100);
assert.ok(r.ok); if (r.ok) { assert.equal(r.value, "Area is $\\pi r^2$ here"); assert.equal(r.caret, 17); }

r = insertEquation("a OLD b", { start: 2, end: 5 }, "x", false, 100);
assert.ok(r.ok); if (r.ok) assert.equal(r.value, "a $x$ b");

r = insertEquation("Line one", { start: 8, end: 8 }, "y=mx", true, 100);
assert.ok(r.ok); if (r.ok) { assert.equal(r.value, "Line one\n$$y=mx$$"); assert.equal(r.caret, r.value.length); }

r = insertEquation("ab", { start: 1, end: 1 }, "z", true, 100);
assert.ok(r.ok); if (r.ok) assert.equal(r.value, "a\n$$z$$\nb");

r = insertEquation("", null, "1", false, 100);
assert.ok(r.ok); if (r.ok) assert.equal(r.value, "$1$");

assert.deepEqual(insertEquation("abc", null, "   ", false, 100), { ok: false, reason: "empty" });
r = insertEquation("x".repeat(11998), null, "ab", false, 12000);
assert.ok(!r.ok && r.reason === "too_long" && r.overBy === 2);
r = insertEquation("x".repeat(11997), null, "a", false, 12000);
assert.ok(r.ok && r.value.length === 12000);

assert.deepEqual(clampSelection("abc", { start: 10, end: 2 }), { start: 2, end: 3 });
assert.deepEqual(clampSelection("abc", { start: -4, end: NaN }), { start: 0, end: 0 });

const py = "def f(n):\n    return n\n";
r = insertEquation(py, { start: py.length, end: py.length }, "n", false, 12000);
assert.ok(r.ok && r.value.startsWith(py), "Python whitespace preserved");
console.log("equation-insert: all assertions passed");
