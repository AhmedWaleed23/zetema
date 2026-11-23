import assert from "node:assert/strict";
import { pageTextFromRuns, splitExercises, type TextRun } from "../src/lib/pdf-text";

// Positioned runs as a PDF page reports them: monospace, 7.2 units per character, 14 units per line.
const W = 7.2;
const run = (str: string, column: number, row: number): TextRun => ({ str, x: 72 + column * W, y: 700 - row * 14, width: str.length * W, height: 12 });

const code = [
  run("1. Fix the function so it counts values at most the limit.", 0, 0),
  run("def count_small(values, limit):", 0, 2),
  run("count = 0", 4, 3),
  run("for v in values:", 4, 4),
  run("if v <= limit and v != 0:", 8, 5),
  run("count += 1", 12, 6),
  run("return count", 4, 7),
  run("2. Explain why total(3) >= 6 is false.", 0, 9),
];
const text = pageTextFromRuns(code);
assert.equal(text, [
  "1. Fix the function so it counts values at most the limit.",
  "",
  "def count_small(values, limit):",
  "    count = 0",
  "    for v in values:",
  "        if v <= limit and v != 0:",
  "            count += 1",
  "    return count",
  "",
  "2. Explain why total(3) >= 6 is false.",
].join("\n"), "indentation levels and comparison operators survive");

// Runs arrive in any order and a line may be split into several runs.
const shuffled = [run("limit:", 16, 5), run("count += 1", 12, 6), run("if v", 8, 5), run("<=", 13, 5)];
assert.equal(pageTextFromRuns(shuffled), "if v <= limit:\n    count += 1");
assert.equal(pageTextFromRuns([]), "");
assert.equal(pageTextFromRuns([run("   ", 0, 0)]), "", "a page with no visible text is treated as having none");

const blocks = splitExercises(text);
assert.equal(blocks.length, 2);
assert.ok(blocks[0]!.startsWith("1. Fix the function") && blocks[0]!.includes("            count += 1") && !blocks[0]!.includes("total(3)"));
assert.equal(blocks[1], "2. Explain why total(3) >= 6 is false.");
assert.deepEqual(splitExercises("Write a function.\nIt has 2 parts.\nUse a loop."), [], "a single exercise is not split");
assert.equal(splitExercises("Exercise 1: add\nx\nExercise 2: subtract\ny").length, 2);
console.info("PASS PDF page text: indentation levels and comparison operators are preserved, split runs are rejoined, and numbered exercises are separated");
