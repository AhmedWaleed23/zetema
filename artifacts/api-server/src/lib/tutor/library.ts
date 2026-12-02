/**
 * Pedagogical Misconception & Diagnostic Catalog (historically named `library.ts`)
 *
 * Maps observed Python failure signatures to competing explanations (`mechanism` misunderstanding vs.
 * `requirement` oversight vs. `recognized` slip), prediction probes, and transfer-problem constraints.
 */
import { runPython, type CallResult } from "./runner";
import { type Plan, type PlanCheck, caseCalls } from "./plan";
import type { CaseView, Evidence } from "./turn";

// A small library of reusable reasoning decisions. An entry is data the app reads; the checks below are
// the only things that can tie an entry to a learner's work. A failed run plus a pattern in the code
// opens a question. Only the learner's own prediction, compared with what the code really did, supports
// a reading of why.
export type Branch = "mechanism" | "requirement" | "recognized";
export type LibraryEntry = {
  id: string;
  version: number;
  name: string;
  scope: string;
  prerequisites: string[];
  triggers: string[];
  // Competing explanations of the same observation, with the evidence for and against each and the
  // teaching moves allowed once that explanation is supported.
  explanations: Record<
    Branch,
    {
      belief: string;
      supports: string;
      contradicts: string;
      moves: string[];
      reply: string;
    }
  >;
  probe: string;
  contrast: string;
  lookalike: string;
  noMatch: string;
  transfer: { keep: string; vary: string; shortcut: string; avoid: string };
  provenance: string;
  review: string;
};

export const LIBRARY: LibraryEntry[] = [
  {
    id: "choose-initial-value",
    version: 1,
    name: "Choose an initial value",
    scope:
      "A running result (largest, smallest, best position) is kept in one variable and updated by comparison while a sequence or range is visited.",
    prerequisites: [
      "variables and assignment",
      "comparison operators",
      "a loop over a sequence or a counted loop",
    ],
    triggers: [
      "The draft sets the running variable to a literal before the loop.",
      "On a checked input the draft returns exactly that literal, and the expected result is different.",
    ],
    explanations: {
      mechanism: {
        belief:
          "The learner expects the first comparison to replace the starting value whatever it is.",
        supports:
          "Their prediction of what the code returns on the failing input differs from what it returned.",
        contradicts: "They predict the returned value correctly.",
        moves: [
          "trace the running variable through the first comparison",
          "self-explanation of the starting line",
        ],
        reply:
          "Your code returned {returned} for {input}, not {claimed}. Look at “{anchor}” and follow that variable by hand through the first value the loop sees: what does it hold before the comparison, and does the comparison change it?",
      },
      requirement: {
        belief:
          "The learner takes the starting value to be a legal answer for every allowed input.",
        supports:
          "They predict the returned value correctly and also give it as the right answer.",
        contradicts: "They name the expected result as the right answer.",
        moves: [
          "restate which inputs are allowed",
          "contrast a legal input where the starting value cannot be the answer",
        ],
        reply:
          "You read your code correctly: it returns {returned} for {input}. The task's answer for that input is {expected}. Is {returned} one of the values that could be the answer for this input, and which inputs does the task allow?",
      },
      recognized: {
        belief:
          "The learner already sees that the code and the task disagree on this input.",
        supports:
          "They predict the returned value correctly and name the expected result as the right answer.",
        contradicts: "Either prediction is off.",
        moves: ["confirm in one sentence", "leave the repair to the learner"],
        reply:
          "Yes. Your code returns {returned} for {input} and the task asks for {expected}; you have found the disagreement. The repair is yours to make. Check it again when you have changed it.",
      },
    },
    probe:
      "Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?",
    contrast:
      "Same code, two inputs: on the first the starting value is replaced by a visited value, on the second no visited value replaces it. A learner whose rule is sound predicts both; a learner who assumes the start never matters mispredicts the second.",
    lookalike:
      "A sum or count that starts at 0, a maximum over a stated non-negative domain that starts at 0, a justified bound, or an explicit not-yet-seen marker are all valid and must not be flagged. Empty-input behaviour is a separate question.",
    noMatch:
      "Without a returned literal on a failing input, the entry stays out of the turn and the ordinary plan-based help applies.",
    transfer: {
      keep: "A running best must start in a state that is consistent with every legal input.",
      vary: "Change the story, the direction (smallest, closest, earliest) and what is returned (a value, a position, a label). Do not reuse a largest-number task.",
      shortcut:
        "Start the running variable at 0 (or another fixed literal) and update by comparison.",
      avoid:
        "Do not mention starting values, initialisation, negative numbers as a warning, or the earlier task.",
    },
    provenance:
      "Authored for this candidate from the course's streamed-maximum and subrange-minimum assignments and the selection and repetition chapter (private build report lists PDF pages). All example drafts are synthetic.",
    review: "builder-authored; awaiting educator review",
  },
  {
    id: "sufficient-evidence-to-return",
    version: 1,
    name: "Decide when the evidence is enough to return",
    scope:
      "A loop inspects items one at a time and the function answers a question about all of them, some of them, or a first or last one.",
    prerequisites: [
      "what return does inside a function",
      "a loop over a sequence",
      "if statements",
    ],
    triggers: [
      "The draft has a return statement inside a loop.",
      "On a checked input the call leaves through that return and the result is wrong.",
    ],
    explanations: {
      mechanism: {
        belief:
          "The learner expects the loop to keep going after the return runs.",
        supports:
          "Their prediction of what the code returns on the failing input differs from what it returned.",
        contradicts: "They predict the returned value correctly.",
        moves: [
          "trace which items the loop reached before the function ended",
          "self-explanation of the return line",
        ],
        reply:
          "Your code returned {returned} for {input}, not {claimed}. Trace that call by hand and stop at “{anchor}”: which items had the loop looked at when that line ran, and what happens to the rest of the loop after it?",
      },
      requirement: {
        belief:
          "The learner takes the evidence seen so far to settle the question.",
        supports:
          "They predict the returned value correctly and also give it as the right answer.",
        contradicts: "They name the expected result as the right answer.",
        moves: [
          "restate what the question asks about the whole input",
          "contrast an input where a later item changes the answer",
        ],
        reply:
          "You read your code correctly: it returns {returned} for {input}. The task's answer for that input is {expected}. Which items of the input would you need to have seen before that answer is certain?",
      },
      recognized: {
        belief:
          "The learner already sees that the function answers too soon on this input.",
        supports:
          "They predict the returned value correctly and name the expected result as the right answer.",
        contradicts: "Either prediction is off.",
        moves: ["confirm in one sentence", "leave the repair to the learner"],
        reply:
          "Yes. Your code returns {returned} for {input} and the task asks for {expected}; you have found the disagreement. The repair is yours to make. Check it again when you have changed it.",
      },
    },
    probe:
      "Before running anything, look at these two calls. What will your code return for each one, and what should the right answer be for the second?",
    contrast:
      "Same code, two inputs: on the first the item that triggers the return really does settle the answer, on the second a later item changes it. Predicting the second separates a learner who thinks the loop continues from one who thinks the early evidence is enough.",
    lookalike:
      "Returning at the first counterexample to an all-items claim, or at the first match when only existence is asked, is correct and must not be flagged. A search for a first or last position can need more looking after a match.",
    noMatch:
      "Without a wrong result that left through a return inside a loop, the entry stays out of the turn and the ordinary plan-based help applies.",
    transfer: {
      keep: "The function may only answer once it has seen enough of the input for the answer to be certain.",
      vary: "Change the story and the kind of question (every item, any item, the last position, a count that must reach a threshold). Do not reuse a sortedness or search-for-a-value task.",
      shortcut: "Return as soon as the first item that looks decisive is seen.",
      avoid:
        "Do not mention returning early, stopping the loop, or the earlier task.",
    },
    provenance:
      "Authored for this candidate from the course's sortedness check, sorted pair-sum, boundary-search and matrix-duplicate assignments and the functions and program efficiency chapters (private build report lists PDF pages). All example drafts are synthetic.",
    review: "builder-authored; awaiting educator review",
  },
];

export const SINGLE_PROBE =
  "Before running anything, look at this call. What will your code return for it, and what should the right answer be?";
export const libraryEntry = (id: string | undefined | null) =>
  LIBRARY.find((e) => e.id === id) ?? null;
// The switch exists so a replay can show the tutor with and without the library on identical inputs.
export const libraryOn = () =>
  process.env.EXPLAINIT_DIAGNOSIS_LIBRARY !== "off";

export type LibraryMatch = {
  entry: LibraryEntry;
  caseId: string;
  contrastId: string | null;
  anchor: string;
  line: number;
};

const indentOf = (line: string) => line.length - line.trimStart().length;
const isCode = (line: string) => !!line.trim() && !line.trim().startsWith("#");
// Lines of the draft that sit inside a loop body, by indentation.
function loopLines(lines: string[]) {
  const inside = new Set<number>();
  const open: number[] = [];
  lines.forEach((line, i) => {
    if (!isCode(line)) return;
    const indent = indentOf(line);
    while (open.length && indent <= open[open.length - 1]!) open.pop();
    if (open.length) inside.add(i);
    if (/^\s*(for|while)\b.*:\s*(#.*)?$/.test(line)) open.push(indent);
  });
  return inside;
}
const literal = (text: string) =>
  text
    .trim()
    .replace(/^\((.*)\)$/, "$1")
    .replace(/\s+/g, "");
const sameValue = (a: string, b: string) =>
  literal(a) === literal(b) ||
  (/^-?\d+(\.\d+)?$/.test(literal(a)) &&
    /^-?\d+(\.\d+)?$/.test(literal(b)) &&
    Number(literal(a)) === Number(literal(b)));

// The running variable is set to a literal before a loop, compared or reassigned inside it, and a
// checked input returns exactly that literal where another value was expected.
function initialValue(lines: string[], failing: CallResult[]) {
  const inside = loopLines(lines);
  for (const [i, line] of lines.entries()) {
    if (inside.has(i)) continue;
    const m =
      /^\s*([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?|None|float\(["']-?inf["']\))\s*(#.*)?$/.exec(
        line,
      );
    if (!m) continue;
    const name = m[1]!,
      start = m[2]!;
    const used = lines.some(
      (other, j) =>
        inside.has(j) &&
        new RegExp(`\\b${name}\\b`).test(other) &&
        (/[<>]/.test(other) || new RegExp(`^\\s*${name}\\s*=[^=]`).test(other)),
    );
    if (!used) continue;
    const hit = failing.find(
      (r) =>
        r.status === "ok" &&
        typeof r.returned === "string" &&
        sameValue(r.returned, start),
    );
    if (hit) return { caseId: hit.id!, anchor: line.trim(), line: i + 1 };
  }
  return null;
}

// A wrong result that left the function through a return inside a loop. The trace of the actual call
// decides which return ran; the shape of the code alone is not enough.
async function earlyReturn(
  plan: Plan,
  check: PlanCheck,
  draft: string,
  lines: string[],
  failing: CallResult[],
) {
  const inside = loopLines(lines);
  const returns = new Set(
    [...inside].filter((i) => /^\s*return\b/.test(lines[i]!)).map((i) => i + 1),
  );
  if (!returns.size || !plan.entry) return null;
  const candidates = failing
    .filter((r) => r.status === "ok")
    .slice(0, 2)
    .map((r) => check.cases.find((c) => c.id === r.id)!)
    .filter(Boolean);
  if (!candidates.length) return null;
  const run = await runPython({
    code: draft,
    calls: caseCalls(plan, candidates).map((c) => ({ ...c, trace: true })),
    traceRows: 400,
  });
  if (run.status !== "completed" || run.syntax) return null;
  for (const call of run.calls) {
    if (call.status !== "ok" || call.traceCut) continue;
    const exit = [...(call.trace ?? [])]
      .reverse()
      .find((row) => row.depth === 0 && row.returns !== undefined);
    if (exit && returns.has(exit.line))
      return {
        caseId: call.id!,
        anchor: lines[exit.line - 1]!.trim(),
        line: exit.line,
      };
  }
  return null;
}

const matches = new Map<string, LibraryMatch | null>();
export async function matchLibrary(
  planId: string,
  plan: Plan,
  check: PlanCheck,
  evidence: Evidence,
  draft: string,
): Promise<LibraryMatch | null> {
  if (!libraryOn() || !evidence.ran || !evidence.failing.length || !plan.entry)
    return null;
  const key = `${planId}\n${draft}`;
  if (matches.has(key)) return matches.get(key)!;
  const lines = draft.split("\n"),
    failing = evidence.failing.filter((r) => r.id);
  const early = await earlyReturn(plan, check, draft, lines, failing);
  const initial = early ? null : initialValue(lines, failing);
  const found = early ?? initial;
  const passing = evidence.results
    .filter((r) => r.match === true && r.id)
    .map((r) => check.cases.find((c) => c.id === r.id)!)
    .filter(Boolean)
    .sort((a, b) => a.args.length - b.args.length)[0];
  const match = found
    ? {
        entry: LIBRARY[early ? 1 : 0]!,
        caseId: found.caseId,
        contrastId: passing?.id ?? null,
        anchor: found.anchor,
        line: found.line,
      }
    : null;
  if (matches.size > 200) matches.delete(matches.keys().next().value!);
  matches.set(key, match);
  return match;
}

// Reads a learner's prediction against what the code actually did. The model only copies out the two
// values the learner stated; which explanation they support is decided here.
export function readPrediction(
  shown: CaseView,
  claimedReturned: string,
  claimedIntended: string,
): Branch | null {
  const actual = shown.returned ?? shown.error ?? "",
    expected = shown.expected ?? "";
  // Only a stated value can be compared with a run; words about a value cannot.
  const isValue = (text: string) => /^(-?\d|\[|\(|\{|["']|True$|False$|None$)/.test(text.trim());
  if (!isValue(claimedReturned) || !actual || !expected) return null;
  if (!sameValue(claimedReturned, actual)) return "mechanism";
  if (!isValue(claimedIntended)) return null;
  if (sameValue(claimedIntended, expected)) return "recognized";
  return sameValue(claimedIntended, actual) ? "requirement" : null;
}

// Reads the values a learner stated straight from their message when that can be done without
// guessing: at most two values, each equal to what the code returned or what the task expects.
export function statedValues(message: string, shown: CaseView) {
  const actual = shown.returned ?? "",
    expected = shown.expected ?? "";
  const found =
    message.match(
      /\[[^\]\n]*\]|\([^()\n]*,[^()\n]*\)|"[^"\n]*"|'[^'\n]*'|\b(?:True|False|None)\b|(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])/g,
    ) ?? [];
  if (!actual || !expected || !found.length || found.length > 2) return null;
  if (!found.every((v) => sameValue(v, actual) || sameValue(v, expected))) return null;
  const agrees = /\b(?:that is|that's|which is|it is|it's|is) (?:the )?(?:right|correct)\b/i.test(message);
  return { returned: found[0]!, intended: found[1] ?? (agrees ? found[0]! : "") };
}
export const REVEAL_ONLY =
  "Here is what your code returned for those calls, next to what the task expects. Compare them with what you predicted.";

export function branchReply(
  entry: LibraryEntry,
  branch: Branch,
  shown: CaseView,
  anchor: string,
  claimed: string,
) {
  const fill: Record<string, string> = {
    returned: shown.returned ?? shown.error ?? "nothing",
    expected: shown.expected ?? "",
    input: shown.input,
    anchor,
    claimed: claimed.trim().slice(0, 60),
  };
  return entry.explanations[branch].reply.replace(
    /\{(\w+)\}/g,
    (_, k: string) => fill[k] ?? "",
  );
}
