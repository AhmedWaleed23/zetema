import type { Step, Task } from "./types";
import { type ExtremeSpec, evaluateExtreme, checkExtremeOutcome } from "./extreme";
import { evaluateCountEvens, evaluateAverage } from "./result";

// Reviewed tutoring material. Every counterexample and trace produced from these
// specs is recomputed by the trusted checks; the prose was written and traced by hand.
const RETURN_CONCEPT = "A function hands a value to whoever called it with return. print only shows text to a person; the caller receives nothing (None in Python). Example from a different program: `area = rectangle_area(3, 4)` can only store 12 if rectangle_area returns 12.";

function greatestSpec(lower: number | null): ExtremeSpec {
  return { direction: "max", lower, upper: null, target: "initialization",
    candidates: [[8, 3], [-8, -3], [3, 8], [-8], [5], [-1, -7, -4], [0, 0], [2, 9, 4]],
    words: { item: "number", items: "numbers", collection: "list", extreme: "greatest", better: "greater", reports: "returns" },
    builtinForbidden: true, sortForbidden: true, needsReason: false };
}
export const EVENT_SPEC: ExtremeSpec = { direction: "min", lower: 0, upper: 1439, target: "initialization",
  candidates: [[840, 510, 615], [510, 840], [700], [0, 5], [1439, 1438], [1439]],
  words: { item: "time", items: "times", collection: "stream", extreme: "earliest", better: "earlier", reports: "reports" },
  builtinForbidden: false, sortForbidden: true, needsReason: true };

const GREATEST_STEPS: Step[][] = [[
  { show: "Before the loop, store the first number of the list as the greatest seen so far.", code: "largest = nums[0]", why: "After reading one number, that number is the greatest you have seen. It is a real observation, not a guess." },
  { show: "Visit each number in the list once.", code: "for n in nums:", why: "The problem allows one pass, so each number gets exactly one comparison." },
  { show: "If the number is greater than the stored one, replace the stored one.", code: "    if n > largest:\n        largest = n", why: "The stored value stays the greatest of everything read so far, because it only changes when something greater arrives." },
  { show: "After the loop, return the stored value.", code: "return largest", why: "Once every number has been read, the greatest seen so far is the greatest in the list.", containsAnswer: true },
], [
  { show: "Before the loop, record that no number has been seen yet.", code: "largest = None", why: "Before reading anything there is no greatest number, and saying so avoids inventing one." },
  { show: "Visit each number in the list once.", code: "for n in nums:", why: "The problem allows one pass, so each number gets exactly one comparison." },
  { show: "Store the number if nothing is stored yet or if it is greater than the stored one.", code: "    if largest is None or n > largest:\n        largest = n", why: "The first number is always stored; after that the stored value only changes when something greater arrives." },
  { show: "After the loop, return the stored value.", code: "return largest", why: "The list is nonempty, so something was stored, and it is the greatest number read.", containsAnswer: true },
]];

const GREATEST_TEXT = "Write a function that returns the greatest number in a nonempty list of integers. Read the values once. You may use a loop or describe your algorithm in ordinary language. Solve it without sorting or calling a built-in maximum function.";
const COUNT_TEXT = "Write a function count_evens(values) that returns the number of even entries in any list of integers. Another part of the program stores the returned number and uses it.";

function greatest(lower: number | null): Task {
  const spec = greatestSpec(lower);
  return { id: "greatest-in-list", label: "Greatest number in a list", subject: "programming", role: "original", target: "initialization",
    concept: "Many one-pass problems work by keeping one small summary of everything read so far and updating it for each new item. Example from a different problem: to add up a list you keep a running total, and before anything is read a total of 0 is true because nothing has been added yet. For your problem, decide what single value would summarize the numbers read so far, and check that it is true at every moment of the pass.",
    topics: [
      { match: /\breturn(s|ing)?\b|\bprint/i, text: RETURN_CONCEPT },
      { match: /\b(variable|remember|store[ds]?|keep|largest|supposed)\b/i, text: "After you have looked at a few numbers, what you want this variable to remember is the greatest value you have seen so far: one value that summarizes everything read up to now. What could your program know after it has read just one number?" },
      { match: /\b(loop|for|iterate|pass)\b/i, text: "A loop visits the numbers one at a time, so at any moment your program has seen only the first few. Whatever it stores has to make sense for just those. Example from a different problem: when counting words in a sentence, the count after three words is 3, whatever comes later." },
    ],
    foothold: "Try it by hand first. Take the list [4, 9, 2] and read it left to right, one number at a time. After each number, what is the one thing you need to remember to be able to answer at the end? Write that in words; it does not need to be code yet. If you would rather see a worked step, ask for one.",
    steps: form => GREATEST_STEPS[form % 2]!,
    evaluate: (draft, message) => evaluateExtreme(spec, draft, message),
    checkOutcome: text => checkExtremeOutcome(spec, text) };
}

const tasks: Record<string, Task> = {
  "count-evens": { id: "count-evens", label: "Count the even entries", subject: "programming", role: "original", target: "return-value",
    concept: RETURN_CONCEPT,
    topics: [
      { match: /\b(even|remainder|%|modulo|mod)\b/i, text: "The remainder operator % tells you what is left after division. Example from a different question: 17 % 5 is 2, because 17 is three fives plus 2. What remainder would tell you something about divisibility in your problem?" },
      { match: /\b(count|counter|tally)\b/i, text: "A counter is a number you start before the loop and increase each time something you care about happens. Example from a different problem: to count the vowels in a word you add one for each vowel you meet." },
    ],
    foothold: "Try it by hand first. For the list [2, 5, 8], go through the entries one at a time and say what you do at each one. Then say what the function should hand to the code that called it.",
    steps: () => [
      { show: "Start a counter at zero before looking at any entry.", code: "count = 0", why: "No entries have been examined yet, so zero even entries is a true statement. It is also the right answer for an empty list." },
      { show: "Visit each entry once.", code: "for v in values:", why: "Every entry has to be tested exactly once." },
      { show: "Add one when the entry is even.", code: "    if v % 2 == 0:\n        count += 1", why: "An even number leaves remainder 0 when divided by 2." },
      { show: "Return the counter to the caller.", code: "return count", why: "The caller stores and uses the number, so the function must hand it back rather than only display it.", containsAnswer: true },
    ],
    evaluate: evaluateCountEvens },
  "earliest-event-time": { id: "earliest-event-time", label: "Event times from a device", subject: "programming", role: "followup", target: "initialization",
    prompt: "A device sends a nonempty stream of event times from one day, in any order. Each time is an integer minute from 0 through 1439. Write or describe a one-pass procedure that reports the earliest observed time after the stream ends. Keep only a constant amount of information. Give a reason your procedure works for any allowed stream.",
    concept: "A one-pass procedure can only keep a small summary of what it has read so far, and that summary has to be true at every moment. Example from a different problem: a running count of events is 0 before any event arrives, and that is true because nothing has arrived.",
    topics: [], foothold: "Try it by hand first. Suppose the stream is 840, then 510, then 615. After each time arrives, what is the one thing you need to keep to be able to report at the end?",
    steps: () => [
      { show: "When the first time arrives, store it as the earliest seen so far.", why: "After one event, that time is the earliest observed. It is a real observation." },
      { show: "For each later time, compare it with the stored one.", why: "Only one value is kept, so each new time gets one comparison." },
      { show: "Replace the stored time when the new one is earlier.", why: "The stored value stays the earliest of everything observed so far." },
      { show: "When the stream ends, report the stored time.", why: "Every event has been compared, so the stored time is the earliest of the day.", containsAnswer: true },
    ],
    evaluate: (draft, message) => /^\s*-?\d+\s*\.?\s*$/.test(message || draft)
      ? { verdict: "insufficient", target: "initialization", targetEvidence: "unassessed", reflect: "", quote: "",
        detail: "A single number can't be checked here: the task asks for a procedure that works for any allowed stream, and a reason.", askReason: "What would your procedure do with each time as it arrives?" }
      : evaluateExtreme(EVENT_SPEC, draft, message),
    notes: { sharedDecision: "Choosing a starting state that is true before or at the first observation instead of an arbitrary value.",
      surfaceDifference: "Minimum instead of maximum, event times instead of list numbers, a stream instead of a list, bounded values instead of unbounded integers.",
      solution: "Store the first observed time, then replace it whenever an earlier time arrives; report it when the stream ends.",
      assumptions: ["The stream is nonempty.", "Every time is an integer from 0 through 1439."],
      shortcutCase: "Starting at 0 and replacing only on an earlier time reports 0 for the stream 840, 510, 615, whose earliest time is 510.",
      alternatives: ["An explicit nothing-seen state.", "A sentinel justified by the bounds, such as 1440.", "Starting at 1439 and keeping the earlier of the stored and new time."] } },
  "average-for-caller": { id: "average-for-caller", label: "A function used by a grading line", subject: "programming", role: "followup", target: "return-value",
    prompt: "A grading program already contains this line:\n\n    final = average(quiz, exam) * 0.9 + bonus\n\nWrite the function average(a, b) so that this line works: it should produce the mean of the two scores. You may write Python or describe the function in ordinary language. Say how the line above gets the value from your function.",
    concept: RETURN_CONCEPT, topics: [],
    foothold: "Start from the line that is already written. For quiz = 80 and exam = 90, what number does that line need in place of `average(quiz, exam)`?",
    steps: () => [
      { show: "Add the two scores.", code: "total = a + b", why: "The mean of two numbers is their sum divided by two." },
      { show: "Halve the sum.", code: "mean = total / 2", why: "Dividing the whole sum, not just one score, gives the mean." },
      { show: "Hand the result back to the caller.", code: "return mean", why: "The grading line multiplies the function's result, so the function has to give a number back.", containsAnswer: true },
    ],
    evaluate: evaluateAverage,
    notes: { sharedDecision: "Returning a value to the caller instead of printing it.",
      surfaceDifference: "Arithmetic on two scores instead of counting in a list; the caller is shown consuming the result in an expression.",
      solution: "def average(a, b):\n    return (a + b) / 2",
      assumptions: ["Both scores are numbers."],
      shortcutCase: "A function that prints the mean makes `average(quiz, exam)` evaluate to None, so the multiplication fails.",
      alternatives: ["return a / 2 + b / 2", "return (a + b) * 0.5", "return statistics.mean([a, b])"] } },
};

const flat = (text: string) => text.replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
const GREATEST_TEMPLATE = /^write a function that returns the greatest number in a nonempty list of (non-?negative |positive )?integers\. read the values once\. you may use a loop or describe your algorithm in ordinary language\. solve it without sorting or calling a built-in maximum function\.$/;
const COUNT_TEMPLATE = /^(write a function count_evens\(values\) that returns|return) the number of even entries in any list( of integers)?\.( another part of the program stores the returned number and uses it\.)?$/;

// Reviewed material applies only when the confirmed wording matches a reviewed template in full.
// A problem that merely mentions the same topic is treated as unseen.
export function matchTask(problemText: string): { taskId: string; params: { lower: number | null } } | null {
  const text = flat(problemText);
  const g = GREATEST_TEMPLATE.exec(text);
  if (g) return { taskId: "greatest-in-list", params: { lower: !g[1] ? null : g[1].startsWith("positive") ? 1 : 0 } };
  if (COUNT_TEMPLATE.test(text)) return { taskId: "count-evens", params: { lower: null } };
  return null;
}
export function getTask(taskId: string, params: { lower: number | null } = { lower: null }): Task | null {
  return taskId === "greatest-in-list" ? greatest(params.lower) : tasks[taskId] ?? null;
}
const FOLLOW_UPS: Record<string, string> = { initialization: "earliest-event-time", "return-value": "average-for-caller" };
export function followUpFor(target: string) { return FOLLOW_UPS[target] ?? null; }

export const TARGET_STATEMENTS: Record<string, { name: string; assisted: string; independent: string }> = {
  initialization: { name: "choosing a starting state", assisted: "Identified an invalid starting value after a counterexample", independent: "Chose a valid starting state" },
  "return-value": { name: "returning a value to the caller", assisted: "Distinguished returning a value from printing it after tracing a caller", independent: "Returned the value to the caller" },
};

export const REVIEWED_PROBLEMS = [
  { id: "greatest-in-list", title: "Greatest number in a list", subject: "programming", text: GREATEST_TEXT, tags: ["python", "loops", "variables"],
    assumptions: ["The list is nonempty.", "Every entry is an integer; entries may be negative."],
    steps: GREATEST_STEPS[0]!.map((s, i) => ({ index: i + 1, expression_or_code: s.code!, action: s.show })), finalAnswer: "The function returns the value stored in largest after one pass.",
    exampleExplanation: "The variable holds the greatest number read so far. It starts as the first number because after reading one number that is the greatest seen, which is true for negative numbers too. Each later number replaces it only when it is greater, so the claim stays true after every step. When the loop ends every number has been read, so the stored value is the greatest in the list. Starting from zero would fail on a list of only negative numbers, because zero was never in the list." },
  { id: "count-evens", title: "Count the even entries", subject: "programming", text: COUNT_TEXT, tags: ["python", "loops", "functions", "conditionals"],
    assumptions: ["Every entry is an integer.", "The list may be empty."],
    steps: tasks["count-evens"]!.steps(0).map((s, i) => ({ index: i + 1, expression_or_code: s.code!, action: s.show })), finalAnswer: "The function returns count, the number of even entries.",
    exampleExplanation: "The counter starts at zero because no even entries have been found before the loop; that also makes an empty list return zero. Each entry is tested once, and an entry is even when dividing by two leaves no remainder, so the counter goes up by one exactly for the even entries. The function returns the counter instead of printing it because the caller needs the number as a value it can store and compute with." },
];
