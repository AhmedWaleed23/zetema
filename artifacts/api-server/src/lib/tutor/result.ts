import type { Finding } from "./types";
import { evalArithmetic, formatNumber } from "./arith";
import { NAME, codeLines, functionBody, looksLikeCode, splitInlineIf } from "./code";

// Trusted checks for "a function computes a number that its caller uses" problems.
const NEGATED_PRINT = /\b(instead of|rather than|not|don'?t|doesn'?t|without|no longer|never)\s+(just\s+|only\s+)?print\w*/g;

export function returnFacts(text: string) {
  const lower = text.toLowerCase().replace(NEGATED_PRINT, " ");
  const returnLine = /^[ \t]*return\b[ \t]*(.*)$/m.exec(text);
  const returns = !!returnLine?.[1]?.trim() || /\breturn(s|ed|ing)?\b|\b(give|hand|send|pass)(s|es|ing)?\b[^.\n;]{0,25}\bback\b/.test(lower.replace(/^[ \t]*return[ \t]*$/m, ""));
  const prints = /\bprint\s*\(|\bprint(s|ed|ing)?\b|\bdisplay(s|ed)?\b|\b(on|to) (the )?(screen|console)\b/.test(lower);
  return { returns, prints, expr: returnLine?.[1]?.replace(/#.*$/, "").trim() ?? null };
}

const CALLER_ALIASES = ["nothing", "no value", "error", "typeerror", "crash", "fail", "none"];
const quoteLine = (text: string, re: RegExp) => (text.split("\n").find(l => re.test(l)) ?? "").trim().slice(0, 200);

const EVEN = (v: string) => `(?:${v}\\s*%\\s*2\\s*==\\s*0|not\\s+${v}\\s*%\\s*2|${v}\\s*%\\s*2\\s*!=\\s*1)`;
const ODD = (v: string) => `(?:${v}\\s*%\\s*2\\s*==\\s*1|${v}\\s*%\\s*2\\s*!=\\s*0|${v}\\s*%\\s*2)`;

// The counting shapes these checks understand; anything else is "not recognised".
function parseCountCode(source: string): { test: "even" | "odd"; ends: "return" | "print" | "none" } | null {
  const lines = splitInlineIf(functionBody(codeLines(source)).body);
  const ending = (text: string, expr: string) => text.replace(/\s+/g, "") === `return${expr}`.replace(/\s+/g, "") ? "return" as const
    : text.replace(/\s+/g, "") === `print(${expr})`.replace(/\s+/g, "") ? "print" as const : null;
  if (lines.length === 1) {
    const one = new RegExp(`^(return\\s+|print\\()\\s*(?:len\\(\\s*\\[\\s*(${NAME})\\s+for\\s+\\2\\s+in\\s+${NAME}\\s+if\\s+(.+?)\\s*\\]\\s*\\)|sum\\(\\s*1\\s+for\\s+(${NAME})\\s+in\\s+${NAME}\\s+if\\s+(.+?)\\s*\\))\\s*\\)?$`).exec(lines[0]!.text);
    if (!one) return null;
    const v = one[2] ?? one[4]!, cond = one[3] ?? one[5]!;
    const test = new RegExp(`^${EVEN(v)}$`).test(cond) ? "even" : new RegExp(`^${ODD(v)}$`).test(cond) ? "odd" : null;
    return test && { test, ends: one[1]!.startsWith("return") ? "return" : "print" };
  }
  if (lines.length < 4 || lines.length > 5) return null;
  const [start, loop, cond, bump, last] = lines;
  const counter = new RegExp(`^(${NAME})\\s*=\\s*0$`).exec(start!.text)?.[1];
  const v = new RegExp(`^for\\s+(?:each\\s+)?(${NAME})\\s+in\\s+${NAME}\\s*:$`).exec(loop!.text)?.[1];
  if (!counter || !v || loop!.indent !== start!.indent || cond!.indent <= loop!.indent || bump!.indent <= cond!.indent) return null;
  const test = new RegExp(`^if\\s+${EVEN(v)}\\s*:$`).test(cond!.text) ? "even" : new RegExp(`^if\\s+${ODD(v)}\\s*:$`).test(cond!.text) ? "odd" : null;
  if (!test || !new RegExp(`^${counter}\\s*(\\+=\\s*1|=\\s*${counter}\\s*\\+\\s*1)$`).test(bump!.text)) return null;
  if (!last) return { test, ends: "none" };
  const ends = last.indent === start!.indent ? ending(last.text, counter) : null;
  return ends && { test, ends };
}

export function evaluateCountEvens(draft: string, message: string): Finding {
  const source = looksLikeCode(draft) || /^\s*(return|print)\b.*\bfor\b/m.test(draft) ? draft : looksLikeCode(message) ? message : null;
  const text = source ?? `${draft}\n${message}`.trim(), lower = text.toLowerCase();
  const code = source ? parseCountCode(source) : null;
  const target = "return-value";
  if (source && !code) return { verdict: "uncertain", target, targetEvidence: "unassessed", reflect: "", quote: "", detail: "I can't check that method by rule." };
  const facts = code ? { returns: code.ends === "return", prints: code.ends === "print" } : returnFacts(text);
  const evenTest = code ? code.test === "even" : /\beven\b/.test(lower.replace(/count_evens|evens\b/g, ""));
  const oddTest = !!code && code.test === "odd";
  const branching = false;
  const counts = !!code || /\b(count|tally|add (one|1)|how many|number of)\b/.test(lower);
  const quote = quoteLine(text, /print|return|give|hand|back/i);
  if (oddTest && counts && !branching) return { verdict: "contradicted", target: "even-test", targetEvidence: "unassessed", reflect: "count the entries that leave remainder 1 when divided by 2", quote: quoteLine(text, /%\s*2/),
    detail: "There is a list where this counts the wrong entries.",
    cases: { pass: "[1, 2]", fail: "[2, 5, 8]", got: "1", gotAliases: [], expected: "2",
      trace: "On [2, 5, 8] your test is true only for 5, so the count is 1. The even entries are 2 and 8, so the count should be 2." },
    hint: "Check which remainder an even number leaves when you divide it by 2, and compare that with your test." };
  if (!(evenTest && counts) || (oddTest && branching)) return { verdict: "uncertain", target, targetEvidence: "unassessed", reflect: "", quote: "", detail: "I can't check that method by rule." };
  const reflect = "go through the list and add one for each even entry";
  if (facts.returns) return { verdict: "supported", target, targetEvidence: "demonstrated", reflect, quote,
    detail: "That works: it adds one for each even entry and returns the count, so a caller receives the number. On an empty list nothing is added, so it returns 0, which is right." };
  if (facts.prints) return { verdict: "contradicted", target, targetEvidence: "not_demonstrated", reflect: `${reflect}, then print the count`, quote,
    detail: "Your counting is right: for [2, 5, 8] it finds 2 even entries. The problem asks the function to return that number, and yours ends by printing it.",
    ask: "Suppose another line of the program runs `n = count_evens([2, 5, 8])` and then uses n. With your function as written, what does n hold?",
    cases: { pass: null, fail: "n = count_evens([2, 5, 8])", got: "None", gotAliases: CALLER_ALIASES, expected: "2",
      trace: "print shows 2 on the screen, but the function hands nothing back, so n is None and the caller cannot use the count." },
    hint: "Compare what the caller needs with what your last line does: one shows a value to a person, the other gives a value to the program." };
  return { verdict: "supported", target, targetEvidence: "unassessed", reflect, quote: "",
    detail: "Your counting is right.", askReason: "One thing to add: how does the rest of the program get the count from your function?" };
}

const MEAN_CASES: [number, number][] = [[80, 90], [0, 10], [7, 8]];

export function evaluateAverage(draft: string, message: string): Finding {
  const text = `${draft}\n${message}`.trim(), lower = text.toLowerCase();
  const facts = returnFacts(text);
  const target = "return-value";
  // Code: only straight-line arithmetic assignments followed by one return or print are evaluated.
  const source = looksLikeCode(draft) ? draft : looksLikeCode(message) ? message : null;
  const fn = source ? functionBody(codeLines(source)) : null;
  const [a, b] = fn && fn.params.length === 2 ? fn.params : ["a", "b"];
  const final = fn?.body[fn.body.length - 1]?.text ?? "";
  const expr = fn ? /^return\s+(.+)$/.exec(final)?.[1] ?? /^print\s*\((.*)\)$/.exec(final)?.[1] ?? null : facts.expr;
  const assignments = fn ? fn.body.slice(0, -1).map(l => new RegExp(`^(${NAME})\\s*=\\s*(.+)$`).exec(l.text)) : [];
  const straight = !!fn && !!expr && fn.params.length === 2 && fn.body.every(l => l.indent === fn.body[0]!.indent) && assignments.every(Boolean);
  const named = expr;
  const values = (fn ? straight : !!expr) ? MEAN_CASES.map(([x, y]) => {
    const vars: Record<string, number> = { [a!]: x, [b!]: y };
    for (const m of assignments) { const v = evalArithmetic(m![2]!, vars); if (v === null) return null; vars[m![1]!] = v; }
    return evalArithmetic(expr!, vars);
  }) : [];
  const computed = values.length > 0 && values.every(v => v !== null);
  if (fn) { facts.returns = /^return\s+\S/.test(final); facts.prints = /^print\s*\(/.test(final); }
  const library = /\b(statistics\.)?mean\s*\(\s*\[?\s*\w+\s*,\s*\w+\s*\]?\s*\)|\bsum\s*\(\s*[\[(]\s*\w+\s*,\s*\w+\s*[\])]\s*\)\s*\/\s*2\b/.test(text);
  const prose = /\b(add|sum|plus|total)\w*\b/.test(lower) && /\b(divid\w*|half|halve\w*|by (two|2)|over (two|2))\b|\/\s*2/.test(lower);
  const quote = quoteLine(text, /print|return|give|hand|back/i);
  const bare = /^\s*-?\d+(\.\d+)?\s*\.?\s*$/.test(message || draft);
  if (bare) return { verdict: "insufficient", target, targetEvidence: "unassessed", reflect: "", quote: "",
    detail: "A single number can't be checked here: the task asks for a function that works for any two scores.", askReason: "What does your function do with its two inputs, step by step?" };
  if (computed && values.some((v, i) => Math.abs(v! - (MEAN_CASES[i]![0] + MEAN_CASES[i]![1]) / 2) > 1e-9)) {
    const i = values.findIndex((v, k) => Math.abs(v! - (MEAN_CASES[k]![0] + MEAN_CASES[k]![1]) / 2) > 1e-9);
    const [x, y] = MEAN_CASES[i]!;
    return { verdict: "contradicted", target: "arithmetic", targetEvidence: "unassessed", reflect: `compute ${named}`, quote: quoteLine(text, /return|print|=/),
      detail: "There are scores for which this expression is not the mean.",
      cases: { pass: null, fail: `average(${x}, ${y})`, got: formatNumber(values[i]!), gotAliases: [], expected: formatNumber((x + y) / 2),
        trace: `With ${a} = ${x} and ${b} = ${y}, the expression ${named} evaluates to ${formatNumber(values[i]!)}. The mean of ${x} and ${y} is ${formatNumber((x + y) / 2)}.` },
      hint: "Work out, in order, which operation your expression performs first." };
  }
  if (fn && !computed && !(library && fn.body.length === 1)) return { verdict: "uncertain", target, targetEvidence: "unassessed", reflect: "", quote: "", detail: "I can't check that method by rule." };
  if (!computed && !library && !prose) return { verdict: "uncertain", target, targetEvidence: "unassessed", reflect: "", quote: "", detail: "I can't check that method by rule." };
  const reflect = "add the two scores and halve the sum";
  if (facts.returns) return { verdict: "supported", target, targetEvidence: "demonstrated", reflect, quote,
    detail: "That works: the function hands the mean back, so `average(quiz, exam)` in the grading line becomes that number and the rest of the line can use it." };
  if (facts.prints) return { verdict: "contradicted", target, targetEvidence: "not_demonstrated", reflect: `${reflect}, then print it`, quote,
    detail: "The arithmetic gives the mean. The grading line needs something else from the function as well.",
    ask: "Trace `final = average(quiz, exam) * 0.9 + bonus` with your function for quiz = 80 and exam = 90. What value does `average(quiz, exam)` stand for in that line?",
    cases: { pass: null, fail: "average(80, 90) * 0.9", got: "None", gotAliases: CALLER_ALIASES, expected: "85",
      trace: "print shows 85 on the screen, but the function hands nothing back, so `average(quiz, exam)` is None and multiplying it by 0.9 fails." },
    hint: "Compare what the grading line needs with what your last line does: one shows a value to a person, the other gives a value to the program." };
  return { verdict: "supported", target, targetEvidence: "unassessed", reflect, quote: "",
    detail: "The arithmetic gives the mean.", askReason: "One thing to add: how does the grading line get that value from your function?" };
}
