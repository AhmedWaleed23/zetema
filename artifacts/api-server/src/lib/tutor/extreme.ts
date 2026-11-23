import type { Cases, Finding } from "./types";
import { NAME, codeLines, functionBody, looksLikeCode, splitInlineIf } from "./code";

// Trusted checks for "keep the best value seen so far in one pass" problems.
// Nothing here runs learner code: a method is reduced to a starting state and an
// update rule, and that abstract rule is traced on hand-chosen inputs.
export type ExtremeSpec = {
  direction: "max" | "min";
  // Inclusive bounds stated by the confirmed problem; null means unbounded.
  lower: number | null;
  upper: number | null;
  candidates: number[][];
  words: { item: string; items: string; collection: string; extreme: string; better: string; reports: string };
  builtinForbidden: boolean;
  sortForbidden: boolean;
  needsReason: boolean;
  target: string;
};

export type Init =
  | { kind: "number"; value: number }
  | { kind: "first" } | { kind: "unseen" }
  | { kind: "infinity"; sign: 1 | -1 }
  | { kind: "unknown" };
export type Update = "strict" | "nonstrict" | "every" | "reversed" | "unknown";
export type Method = { init: Init; update: Update; sorts: boolean; builtin: boolean; reduce: boolean; revisitsFirst: boolean; printsOnly: boolean; quote: string };

const NEGATED = /\b(without|no|not|never|instead of|rather than|avoid(?:ing)?|don'?t|doesn'?t|can'?t|cannot|isn'?t)\b[^.\n;]{0,30}\b(sort\w*|built-?in\w*|max\w*|min\w*|print\w*)/g;
export const listText = (xs: number[]) => `[${xs.join(", ")}]`;
const firstLine = (text: string, re: RegExp) => text.split("\n").find(line => re.test(line))?.trim() ?? "";

// Reads the one loop shape these checks understand:
//   stored = <start> / for x in seq: / if <x beats stored>: / stored = x / return stored
// Any other statement, branch or indentation makes the attempt "not recognised".
export function parseExtremeCode(source: string, spec: ExtremeSpec): Method | null {
  const { body } = functionBody(codeLines(source));
  const lines = splitInlineIf(body);
  if (lines.length < 3 || lines.length > 5) return null;
  const [start, loop, third, fourth, fifth] = lines;
  const base = start!.indent;
  const assign = new RegExp(`^(${NAME})\\s*=\\s*(.+)$`).exec(start!.text);
  if (!assign || loop!.indent !== base) return null;
  const stored = assign[1]!, value = assign[2]!.trim();
  const each = new RegExp(`^for\\s+(?:each\\s+)?(${NAME})\\s+in\\s+(${NAME})(\\[1:\\])?\\s*:$`).exec(loop!.text);
  const indexed = new RegExp(`^for\\s+(${NAME})\\s+in\\s+range\\(\\s*(?:(0|1)\\s*,\\s*)?len\\(\\s*(${NAME})\\s*\\)\\s*\\)\\s*:$`).exec(loop!.text);
  if (!each && !indexed) return null;
  const seq = each ? each[2]! : indexed![3]!;
  const candidate = each ? each[1]! : `${seq}[${indexed![1]}]`;
  const skipsFirst = each ? !!each[3] : indexed![2] === "1";
  let init: Init;
  if (/^-?\d+$/.test(value)) init = { kind: "number", value: Number(value) };
  else if (value === `${seq}[0]`) init = { kind: "first" };
  else if (value === "None") init = { kind: "unseen" };
  else if (/^(-\s*(math\.)?inf|float\(\s*['"]-inf['"]\s*\))$/.test(value)) init = { kind: "infinity", sign: -1 };
  else if (/^((math\.)?inf|float\(\s*['"]\+?inf['"]\s*\))$/.test(value)) init = { kind: "infinity", sign: 1 };
  else return null;
  if (skipsFirst && init.kind !== "first") return null;
  const same = (a: string, b: string) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");
  let update: Update, last: typeof fifth;
  const fn = spec.direction;
  const folded = new RegExp(`^${stored}\\s*=\\s*${fn}\\(\\s*(.+?)\\s*,\\s*(.+?)\\s*\\)$`).exec(third!.text);
  if (folded && third!.indent > base) {
    if (init.kind === "unseen" || ![[stored, candidate], [candidate, stored]].some(([a, b]) => same(folded[1]!, a!) && same(folded[2]!, b!))) return null;
    update = "every"; last = fourth;
    if (fifth) return null;
  } else {
    const cond = /^if\s+(.+):$/.exec(third!.text);
    if (!cond || third!.indent <= base || !fourth || fourth.indent <= third!.indent || !same(fourth.text, `${stored}=${candidate}`)) return null;
    const guard = new RegExp(`^${stored}\\s+is\\s+None\\s+or\\s+(.+)$`).exec(cond[1]!);
    if ((init.kind === "unseen") !== !!guard) return null;
    const compare = /^(.+?)\s*(<=|>=|<|>)\s*(.+)$/.exec(guard ? guard[1]! : cond[1]!);
    if (!compare) return null;
    const [, left, rawOp, right] = compare;
    let op = rawOp!;
    if (same(left!, stored) && same(right!, candidate)) op = ({ "<": ">", "<=": ">=", ">": "<", ">=": "<=" } as Record<string, string>)[op]!;
    else if (!(same(left!, candidate) && same(right!, stored))) return null;
    const wants = spec.direction === "max" ? ">" : "<";
    update = op === wants ? "strict" : op === `${wants}=` ? "nonstrict" : "reversed";
    last = fifth;
  }
  let printsOnly = false;
  if (last) {
    if (last.indent !== base) return null;
    if (same(last.text, `print(${stored})`)) printsOnly = true;
    else if (!same(last.text, `return ${stored}`)) return null;
  }
  return { init, update, sorts: false, builtin: update === "every", reduce: false, revisitsFirst: init.kind === "first" && !skipsFirst, printsOnly, quote: start!.text };
}

export function extractMethod(text: string, spec: ExtremeSpec): Method {
  const lower = text.toLowerCase().replace(NEGATED, " ");
  const fn = spec.direction;
  const better = spec.direction === "max" ? /\b(larger|bigger|greater|higher|more than|exceeds)\b/ : /\b(smaller|earlier|less|lower|sooner)\b/;
  const worse = spec.direction === "max" ? /\b(smaller|less|lower)\b/ : /\b(larger|bigger|greater|higher)\b/;
  const superlative = spec.direction === "max" ? "largest|biggest|greatest|highest|maximum" : "smallest|earliest|lowest|least|minimum";

  let init: Init = { kind: "unknown" };
  const numeric = /^[ \t]*[A-Za-z_]\w*[ \t]*=[ \t]*(-?\d+)[ \t]*(?:#.*)?$/m.exec(text)
    ?? /\b(?:start|begin|initiali[sz]|init|set)\w*\b[^.\n;]{0,40}?\b(?:at|to|with|as|from|is|=)\s+(-?\d+|zero)\b/.exec(lower);
  if (/\bnone\b|\bnull\b|nothing (seen|yet|stored|so far)|no (value|number|time|event|item) (yet|seen|so far)|not seen|unseen|haven'?t seen|empty (at first|initially|to start)|\bundefined\b/.test(lower)) init = { kind: "unseen" };
  else if (/=\s*\w+\s*\[\s*0\s*\]|=\s*next\s*\(/.test(text)
    || /\b(start|begin|initiali[sz]e|set|store|take|use|assign|remember|keep|save|hold)\w*\b[^.\n;]{0,50}\bfirst\b/.test(lower)
    || /\bfirst\b[^.\n;]{0,40}\b(store|keep|remember|save|take|becomes?)\b/.test(lower)) init = { kind: "first" };
  else if (/-\s*(math\.)?inf\b|['"]-inf['"]|\b(negative|minus) infinity\b/.test(lower)) init = { kind: "infinity", sign: -1 };
  else if (/\b(math\.)?inf\b|['"]\+?inf['"]|\binfinity\b/.test(lower)) init = { kind: "infinity", sign: 1 };
  else if (numeric) init = { kind: "number", value: numeric[1] === "zero" ? 0 : Number(numeric[1]) };

  let update: Update = "unknown";
  const tracked = /^[ \t]*([A-Za-z_]\w*)[ \t]*=/m.exec(text)?.[1];
  const comparison = /\b(?:if|elif|while)\b[^\n:]*?([\w.\[\]]+)\s*(<=|>=|<|>)\s*([\w.\[\]]+)/.exec(text);
  if (new RegExp(`\\b${fn}\\s*\\(\\s*[\\w.\\[\\]]+\\s*,\\s*[\\w.\\[\\]]+\\s*\\)`).test(text)
    || new RegExp(`\\b(take|keep|use|apply|appl\\w+)\\w*\\b[^.\\n;]{0,30}\\b(${fn}|${fn}imum|${spec.direction === "max" ? "larger|greater|bigger|later" : "smaller|earlier|lesser"}) (of|with|between|on)\\b`).test(lower)) update = "every";
  else if (comparison && tracked) {
    const [, left, rawOp, right] = comparison;
    // Normalise to "candidate OP stored".
    const op = left === tracked ? ({ "<": ">", "<=": ">=", ">": "<", ">=": "<=" } as Record<string, string>)[rawOp!]! : rawOp!;
    const storedSide = left === tracked || right === tracked;
    const wants = spec.direction === "max" ? ">" : "<";
    if (storedSide) update = op === wants ? "strict" : op === `${wants}=` ? "nonstrict" : "reversed";
  } else if (/\b(stored|current|saved|kept|remembered|old|existing|previous)\b[^.\n;,]{0,25}\b(is|was)\b[^.\n;,]{0,12}\b(larger|bigger|greater|higher|smaller|less|lower|earlier|later)\b/.test(lower)) update = "unknown";
  else if (better.test(lower) && !worse.test(lower)) update = "strict";
  else if (new RegExp(`\\bkeep\\w*\\b[^.\\n;]{0,25}\\b(${superlative})\\b`).test(lower)) update = "strict";

  const sorts = /\bsort(ed|ing|s)?\b|\.sort\s*\(/.test(lower);
  const builtin = new RegExp(`\\b${fn}\\s*\\(`).test(text.replace(/def\s+\w+\s*\(/g, "")) || new RegExp(`built-?in\\s+${fn}|\\b${fn}(imum)?\\s+function`).test(lower);
  const reduce = /\breduce\s*\(\s*lambda\s+(\w+)\s*,\s*(\w+)\s*:/.test(text);
  const revisitsFirst = init.kind === "first" && /\bfor\s+\w+\s+in\s+\w+\s*:/.test(text);
  const printsOnly = /\bdef\s+\w+/.test(text) && /\bprint\s*\(/.test(text) && !/\breturn\b/.test(text);
  const quote = firstLine(text, /=\s*(-?\d+|\w+\[0\]|None|float)|start|begin|first|nothing|initial/i).slice(0, 200);
  return { init, update, sorts, builtin, reduce, revisitsFirst, printsOnly, quote };
}

const beats = (spec: ExtremeSpec, a: number, b: number) => spec.direction === "max" ? a > b : a < b;
export const trueExtreme = (spec: ExtremeSpec, input: number[]) => input.reduce((a, b) => beats(spec, b, a) ? b : a);

export function simulate(spec: ExtremeSpec, method: Method, input: number[]) {
  const { item, better, reports } = spec.words;
  const lines: string[] = [];
  let state: number | undefined;
  const { init } = method;
  if (init.kind === "number") { state = init.value; lines.push(`It starts at ${state}.`); }
  else if (init.kind === "infinity") { state = init.sign * Infinity; lines.push(`It starts at ${init.sign < 0 ? "negative" : "positive"} infinity.`); }
  else if (init.kind === "first") { state = input[0]; lines.push(`It starts with the first ${item}, ${state}.`); }
  else lines.push("Nothing is stored yet.");
  const show = (v: number) => Number.isFinite(v) ? String(v) : v < 0 ? "negative infinity" : "positive infinity";
  input.forEach((x, index) => {
    if (init.kind === "first" && index === 0 && !method.revisitsFirst) return;
    if (state === undefined) { state = x; lines.push(`${x} is the first ${item}, so it is stored.`); return; }
    const replace = method.update === "reversed" ? beats(spec, state, x)
      : beats(spec, x, state) || (method.update === "nonstrict" && x === state);
    if (replace) { lines.push(`${x} replaces ${show(state)}.`); state = x; }
    else lines.push(`${x} is not ${better} than ${show(state)}, so it stays ${show(state)}.`);
  });
  lines.push(`It ${reports} ${show(state!)}.`);
  return { result: state!, trace: lines.join(" ") };
}

export function inDomain(spec: ExtremeSpec, input: number[]) {
  return input.length > 0 && input.every(x => Number.isInteger(x) && (spec.lower === null || x >= spec.lower) && (spec.upper === null || x <= spec.upper));
}

// A numeric start is safe only when the problem's stated bounds make it impossible to beat wrongly.
function analyticallyValid(spec: ExtremeSpec, method: Method) {
  const { init } = method;
  if (method.update === "reversed" || method.update === "unknown") return false;
  if (init.kind === "first" || init.kind === "unseen") return true;
  if (init.kind === "infinity") return spec.direction === "max" ? init.sign < 0 : init.sign > 0;
  if (init.kind === "number") return spec.direction === "max" ? spec.lower !== null && init.value <= spec.lower : spec.upper !== null && init.value >= spec.upper;
  return false;
}

export function judge(spec: ExtremeSpec, method: Method): { status: "valid" | "invalid" | "unknown"; cases?: Cases } {
  if (method.init.kind === "unknown" || method.update === "unknown") return { status: "unknown" };
  const pool = spec.candidates.filter(c => inDomain(spec, c));
  if (method.init.kind === "number" && Number.isInteger(method.init.value)) {
    const n = method.init.value, away = spec.direction === "max" ? -1 : 1;
    pool.push([n + 5 * away, n + 2 * away], [n + away]);
  }
  const run = (input: number[]) => ({ input, ...simulate(spec, method, input), expected: trueExtreme(spec, input) });
  const runs = pool.filter(c => inDomain(spec, c)).map(run);
  const fail = runs.find(r => r.result !== r.expected);
  if (!fail) return analyticallyValid(spec, method) ? { status: "valid" } : { status: "unknown" };
  const pass = runs.find(r => r.result === r.expected && r.input.length === fail.input.length) ?? runs.find(r => r.result === r.expected);
  return { status: "invalid", cases: {
    pass: pass ? listText(pass.input) : null, fail: listText(fail.input), got: String(fail.result), gotAliases: [],
    expected: String(fail.expected), trace: `${fail.trace} The ${spec.words.extreme} ${spec.words.item} there is ${fail.expected}.`,
  } };
}

export function describeMethod(spec: ExtremeSpec, method: Method) {
  const { item, better } = spec.words, { init } = method;
  const start = init.kind === "number" ? `start at ${init.value}`
    : init.kind === "first" ? `start from the first ${item}`
    : init.kind === "unseen" ? `start with nothing stored and store the first ${item} when it arrives`
    : init.kind === "infinity" ? `start at ${init.sign < 0 ? "negative" : "positive"} infinity` : "";
  const step = method.update === "strict" ? `replace the stored value when ${/^[aeiou]/.test(better) ? "an" : "a"} ${better} ${item} arrives`
    : method.update === "nonstrict" ? `replace the stored value when the next ${item} is ${better} or equal`
    : method.update === "every" ? `keep the ${better} of the stored value and each ${item}`
    : method.update === "reversed" ? `replace the stored value when the next ${item} is not ${better}` : "";
  return [start, step].filter(Boolean).join(", then ");
}

function whyValid(spec: ExtremeSpec, method: Method) {
  const { item, items, extreme } = spec.words, { init } = method;
  if (init.kind === "first") return `Starting from the first ${item} means the stored value is always one you have actually read, so it is right after one ${item} and stays right as each later one is compared.${method.revisitsFirst ? ` Comparing the first ${item} with itself again is redundant but harmless.` : ""}`;
  if (init.kind === "unseen") return `Keeping an explicit "nothing seen yet" state means the first ${item} is stored as soon as it arrives, so it is already accounted for; after that the comparison keeps the ${extreme}.`;
  if (init.kind === "infinity") return `That starting value loses to every possible ${item}, so the first ${item} always replaces it and the result is one of the ${items} you read.`;
  if (init.kind === "number") {
    const bound = spec.direction === "max" ? spec.lower : spec.upper;
    return init.value === bound
      ? `${init.value} is the ${spec.direction === "max" ? "smallest" : "largest"} value this problem allows, and there is always at least one ${item}, so the stored value ends as the ${extreme} one you read.`
      : `${init.value} is outside the allowed range on the ${spec.direction === "max" ? "low" : "high"} side, so the first ${item} always replaces it.`;
  }
  return "";
}

const REASON = /\b(because|since|so that|therefore|always|any|every|guarantee\w*|never|at most|at least|no (time|event|value|number))\b/i;
const BOUND_REASON = /\b(later|bigger|greater|larger|more|higher|smaller|less|lower|earlier) than (any|every|all|infinity|\d+)|\b(nothing|none) (can|could|is|will)\b|\bcan'?t be (later|bigger|greater|larger|more|higher|smaller|less|lower|earlier)|at most|at least|maximum|minimum|upper bound|lower bound|out of range|outside|never (occur|happen|appear)|no (time|event|value|number) (can|could|is|will)|allowed|possible\b/i;

export function evaluateExtreme(spec: ExtremeSpec, draft: string, message: string): Finding {
  // Code is read structurally and on its own; prose is read from the attempt and the message together.
  const source = looksLikeCode(draft) ? draft : looksLikeCode(message) ? message : null;
  const text = source ?? `${draft}\n${message}`.trim();
  const parsed = source ? parseExtremeCode(source, spec) : null;
  const loose = extractMethod(text, spec);
  const unread: Method = { ...loose, init: { kind: "unknown" }, update: "unknown", printsOnly: false, revisitsFirst: false };
  const method = !source ? loose : parsed ? { ...parsed, sorts: loose.sorts, builtin: loose.builtin } : loose.reduce ? loose : unread;
  const base = { target: spec.target, reflect: describeMethod(spec, method), quote: method.quote };
  const { item, collection, extreme } = spec.words;
  if (spec.sortForbidden && method.sorts) return { ...base, verdict: "violates", targetEvidence: "unassessed",
    detail: `Sorting would produce the right ${item}, so this is not a wrong answer. It breaks a rule of this problem, though: the ${collection} must be read once, without sorting.` };
  if (spec.builtinForbidden && method.builtin) return { ...base, verdict: "violates", targetEvidence: "unassessed",
    detail: `That would give the right result, but this problem asks you to solve it without calling a built-in ${spec.direction === "max" ? "maximum" : "minimum"} function.` };
  if (method.reduce) {
    const ok = /lambda\s+(\w+)\s*,\s*(\w+)\s*:\s*(?:\1\s+if\s+\1\s*(>=?|<=?)\s*\2\s+else\s+\2|\2\s+if\s+\2\s*(>=?|<=?)\s*\1\s+else\s+\1)/.exec(text);
    const op = ok?.[3] ?? ok?.[4];
    if (op && op.startsWith(spec.direction === "max" ? ">" : "<")) return { ...base, verdict: "supported", targetEvidence: "bypassed", reflect: "fold the list with a keep-the-better comparison",
      detail: `That works: reduce reads the ${collection} once and your comparison keeps the ${extreme} of each pair. reduce takes its starting value from the ${collection} itself, so your code never had to choose one.` };
    return { ...base, verdict: "uncertain", targetEvidence: "unassessed", detail: "I can't check that reduce expression by rule." };
  }
  const judged = judge(spec, method);
  if (judged.status === "unknown") return { ...base, verdict: "uncertain", targetEvidence: "unassessed", detail: "I can't check that method by rule." };
  if (judged.status === "invalid") return { ...base, verdict: "contradicted", targetEvidence: "not_demonstrated", cases: judged.cases!,
    detail: `There is an allowed ${collection} where this rule gives the wrong result.`,
    hint: method.update === "reversed"
      ? `Look at the comparison that decides when to replace the stored value. Say in words what should be true of a new ${item} for it to take over.`
      : `Look at where your stored value comes from before any ${item} has been read. On ${judged.cases!.fail} it was never one of the ${spec.words.items}. What could you store at the start that is guaranteed to be something you actually read?` };
  if (method.printsOnly) return { ...base, verdict: "contradicted", target: "return-value", targetEvidence: "not_demonstrated",
    cases: { pass: null, fail: "result = your_function([4, 9, 2])", got: "None", gotAliases: ["nothing", "no value", "error", "typeerror", "crash", "fail"], expected: "9",
      trace: "print shows 9 on the screen, but the function hands nothing back, so result is None and the rest of the program cannot use it." },
    detail: `Your method finds the ${extreme} ${item}. The problem asks the function to return it, and yours ends by printing.`,
    ask: "Suppose another line of the program runs `result = your_function([4, 9, 2])` and then uses result. With your function as written, what does result hold?",
    hint: "Compare what the caller needs with what your last line does: one shows a value to a person, the other gives a value to the program." };
  const sentinel = method.init.kind === "number" || method.init.kind === "infinity";
  const reasoned = spec.needsReason ? (sentinel ? BOUND_REASON : REASON).test(message || draft) : true;
  if (reasoned) return { ...base, verdict: "supported", targetEvidence: "demonstrated", detail: `That works. ${whyValid(spec, method)}` };
  // The justification is the learner's to give, so it is not stated here.
  return { ...base, verdict: "supported", targetEvidence: "unassessed", detail: `That procedure ${spec.words.reports} the right ${item}.`, askReason: sentinel
    ? `One thing to add: why is ${method.init.kind === "number" ? method.init.value : "that starting value"} a safe place to start for every allowed ${collection}?`
    : `One thing to add: in a sentence, why does it work for any allowed ${collection}, not just one example?` };
}

// "for [-8, -3] it returns 0": a claimed output on a stated input, with no method.
export function checkExtremeOutcome(spec: ExtremeSpec, text: string) {
  const list = /\[\s*(-?\d+(?:\s*,\s*-?\d+)*)\s*\]/.exec(text);
  if (!list) return null;
  const input = list[1]!.split(",").map(s => Number(s.trim()));
  const after = text.slice(list.index + list[0].length);
  const claim = /\b(?:returns?|gives?|got|get|outputs?|prints?|reports?|is|was|=)\b[^\d\n-]{0,20}(-?\d+)/i.exec(after) ?? /(-?\d+)/.exec(text.slice(0, list.index));
  if (!claim || !inDomain(spec, input)) return null;
  const expected = trueExtreme(spec, input);
  return { input: listText(input), claimed: claim[1]!, expected: String(expected), right: Number(claim[1]) === expected };
}
