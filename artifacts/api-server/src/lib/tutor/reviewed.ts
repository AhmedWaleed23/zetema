/**
 * Hand-Authored Seed Teaching Plans (historically named `reviewed.ts`)
 *
 * Prewritten, human-verified teaching plans for built-in library exercises. Stored in the same
 * shape as model-prepared plans and executed through the same Pyodide checker before use.
 */
import type { Plan } from "./plan";

// Shared library problems with a teaching plan written and traced by hand. A reviewed plan is ordinary
// plan data: it is stored like a model-prepared plan and checked by the same runner before use.
const GREATEST_TEXT =
  "Write a function that returns the greatest number in a nonempty list of integers. Read the values once. You may use a loop or describe your algorithm in ordinary language. Solve it without sorting or calling a built-in maximum function.";
const COUNT_TEXT =
  "Write a function count_evens(values) that returns the number of even entries in any list of integers. Another part of the program stores the returned number and uses it.";

const greatestPlan: Plan = {
  title: "Greatest number in a list",
  language: "python",
  stated_language: "",
  summary:
    "A nonempty list of integers goes in. One integer comes out: the largest value that appears in the list.",
  constraints: [
    {
      text: "The list is nonempty and its entries are integers, which may be negative.",
      kind: "domain",
      source: "stated",
      bound: "none",
    },
    {
      text: "Read the values once.",
      kind: "rule",
      source: "stated",
      bound: "none",
    },
    {
      text: "Do not sort and do not call a built-in maximum function.",
      kind: "rule",
      source: "stated",
      bound: "none",
    },
  ],
  ambiguity: null,
  entry: { name: "greatest", params: ["nums"] },
  reference:
    "def greatest(nums):\n    largest = nums[0]\n    for n in nums:\n        if n > largest:\n            largest = n\n    return largest\n",
  oracle: "def greatest(nums):\n    return sorted(nums)[-1]\n",
  alternatives: [
    {
      approach:
        "Start from an explicit nothing-seen-yet marker such as None and store the first number when it arrives.",
      acceptable: true,
      reason: "The stored value is always a real observation.",
    },
    {
      approach: "Start from zero or another fixed number.",
      acceptable: false,
      reason:
        "A fixed starting value that is not in the list is returned for lists whose numbers are all below it.",
    },
    {
      approach: "Sort the list and take the last entry, or call max.",
      acceptable: false,
      reason: "The assignment forbids sorting and the built-in maximum.",
    },
  ],
  cases: [
    {
      args: "([8, 3],)",
      expected: "8",
      source: "derived",
      purpose: "ordinary list with the greatest first",
    },
    {
      args: "([3, 8],)",
      expected: "8",
      source: "derived",
      purpose: "greatest last",
    },
    {
      args: "([-8, -3],)",
      expected: "-3",
      source: "derived",
      purpose:
        "all negative: separates a fixed starting value from a real observation",
    },
    {
      args: "([-8],)",
      expected: "-8",
      source: "derived",
      purpose: "single negative entry",
    },
    {
      args: "([5],)",
      expected: "5",
      source: "derived",
      purpose: "single entry",
    },
    {
      args: "([-1, -7, -4],)",
      expected: "-1",
      source: "derived",
      purpose: "greatest negative first",
    },
    {
      args: "([0, 0],)",
      expected: "0",
      source: "derived",
      purpose: "equal entries",
    },
    {
      args: "([2, 9, 4],)",
      expected: "9",
      source: "derived",
      purpose: "greatest in the middle",
    },
  ],
  compare: "exact",
  scaling: null,
  concept: {
    name: "A running summary",
    explanation:
      "Many one-pass problems work by keeping one small summary of everything read so far and updating it for each new item. Example from a different problem: to add up a list you keep a running total, and before anything is read a total of 0 is true because nothing has been added yet. For your problem, decide what single value would summarize the numbers read so far, and check that it is true at the very start.",
  },
  footholds: [
    "Try it by hand first. Take the list [4, 9, 2] and read it left to right, one number at a time. After each number, what is the one thing you need to remember to be able to answer at the end?",
    "Whatever you keep has to be true after reading only the first number. What do you actually know at that moment?",
  ],
  steps: [
    {
      action:
        "Before the loop, store the first number of the list as the greatest seen so far.",
      code: "largest = nums[0]",
      why: "After reading one number, that number is the greatest you have seen. It is a real observation, not a guess.",
      contains_answer: false,
    },
    {
      action: "Visit each number in the list once.",
      code: "for n in nums:",
      why: "The problem allows one pass, so each number gets exactly one comparison.",
      contains_answer: false,
    },
    {
      action:
        "If the number is greater than the stored one, replace the stored one.",
      code: "    if n > largest:\n        largest = n",
      why: "The stored value stays the greatest of everything read so far, because it only changes when something greater arrives.",
      contains_answer: false,
    },
    {
      action: "After the loop, return the stored value.",
      code: "return largest",
      why: "Once every number has been read, the greatest seen so far is the greatest in the list.",
      contains_answer: true,
    },
  ],
  decisions: [
    {
      id: "starting-state",
      name: "choosing a starting value that is true before the loop",
      description:
        "The stored value must be a real observation or an explicit nothing-seen marker, not an arbitrary number.",
    },
    {
      id: "update-rule",
      name: "deciding when the stored value changes",
      description:
        "Replace the stored value only when a greater number arrives.",
    },
  ],
};

const countPlan: Plan = {
  title: "Count the even entries",
  language: "python",
  stated_language: "",
  summary:
    "A list of integers goes in, possibly empty. One number comes out: how many of the entries are even. The caller stores and uses that number.",
  constraints: [
    {
      text: "The function is named count_evens and takes one list.",
      kind: "output",
      source: "stated",
      bound: "none",
    },
    {
      text: "The count is returned to the caller, which stores and uses it.",
      kind: "output",
      source: "stated",
      bound: "none",
    },
    {
      text: "The list may be empty; entries are integers.",
      kind: "domain",
      source: "assumed",
      bound: "none",
    },
  ],
  ambiguity: null,
  entry: { name: "count_evens", params: ["values"] },
  reference:
    "def count_evens(values):\n    count = 0\n    for v in values:\n        if v % 2 == 0:\n            count += 1\n    return count\n",
  oracle:
    "def count_evens(values):\n    return len([v for v in values if v // 2 * 2 == v])\n",
  alternatives: [
    {
      approach: "Build a list of the even entries and return its length.",
      acceptable: true,
      reason: "Same result; nothing forbids it.",
    },
    {
      approach: "Print the count instead of returning it.",
      acceptable: false,
      reason: "The caller receives nothing to store.",
    },
  ],
  cases: [
    {
      args: "([2, 5, 8],)",
      expected: "2",
      source: "derived",
      purpose: "ordinary mix",
    },
    { args: "([],)", expected: "0", source: "derived", purpose: "empty list" },
    {
      args: "([1, 3, 5],)",
      expected: "0",
      source: "derived",
      purpose: "no even entries",
    },
    {
      args: "([4],)",
      expected: "1",
      source: "derived",
      purpose: "single even entry",
    },
    {
      args: "([0, -2, 7],)",
      expected: "2",
      source: "derived",
      purpose: "zero and a negative even number",
    },
    {
      args: "([2, 2, 2, 2],)",
      expected: "4",
      source: "derived",
      purpose: "all even: separates counting from returning early",
    },
  ],
  compare: "exact",
  scaling: null,
  concept: {
    name: "Returning a value",
    explanation:
      "A function hands a value to whoever called it with return. print only shows text to a person; the caller receives nothing (None in Python). Example from a different program: `area = rectangle_area(3, 4)` can only store 12 if rectangle_area returns 12.",
  },
  footholds: [
    "Try it by hand first. For the list [2, 5, 8], go through the entries one at a time and say what you do at each one.",
    "Then say what the function should hand to the code that called it.",
  ],
  steps: [
    {
      action: "Start a counter at zero before looking at any entry.",
      code: "count = 0",
      why: "No entries have been examined yet, so zero even entries is a true statement. It is also the right answer for an empty list.",
      contains_answer: false,
    },
    {
      action: "Visit each entry once.",
      code: "for v in values:",
      why: "Every entry has to be tested exactly once.",
      contains_answer: false,
    },
    {
      action: "Add one when the entry is even.",
      code: "    if v % 2 == 0:\n        count += 1",
      why: "An even number leaves remainder 0 when divided by 2.",
      contains_answer: false,
    },
    {
      action: "Return the counter to the caller.",
      code: "return count",
      why: "The caller stores and uses the number, so the function must hand it back rather than only display it.",
      contains_answer: true,
    },
  ],
  decisions: [
    {
      id: "return-value",
      name: "returning the result to the caller instead of printing it",
      description: "The caller needs a value it can store and compute with.",
    },
    {
      id: "even-test",
      name: "testing each entry for evenness once",
      description: "An entry is even when dividing by two leaves no remainder.",
    },
  ],
};

const publicSteps = (plan: Plan) =>
  plan.steps.map((s, i) => ({
    index: i + 1,
    expression_or_code: s.code,
    action: s.action,
  }));
export const REVIEWED_PROBLEMS = [
  {
    id: "greatest-in-list",
    title: greatestPlan.title,
    subject: "programming",
    text: GREATEST_TEXT,
    tags: ["python", "loops", "variables"],
    assumptions: [
      "The list is nonempty.",
      "Every entry is an integer; entries may be negative.",
    ],
    steps: publicSteps(greatestPlan),
    finalAnswer:
      "The function returns the value stored in largest after one pass.",
    exampleExplanation:
      "The variable holds the greatest number read so far. It starts as the first number because after reading one number that is the greatest seen, which is true for negative numbers too. Each later number replaces it only when it is greater, so the claim stays true after every step. When the loop ends every number has been read, so the stored value is the greatest in the list. Starting from zero would fail on a list of only negative numbers, because zero was never in the list.",
  },
  {
    id: "count-evens",
    title: countPlan.title,
    subject: "programming",
    text: COUNT_TEXT,
    tags: ["python", "loops", "functions", "conditionals"],
    assumptions: ["Every entry is an integer.", "The list may be empty."],
    steps: publicSteps(countPlan),
    finalAnswer: "The function returns count, the number of even entries.",
    exampleExplanation:
      "The counter starts at zero because no even entries have been found before the loop; that also makes an empty list return zero. Each entry is tested once, and an entry is even when dividing by two leaves no remainder, so the counter goes up by one exactly for the even entries. The function returns the counter instead of printing it because the caller needs the number as a value it can store and compute with.",
  },
];
export const REVIEWED_PLANS: { text: string; plan: Plan }[] = [
  { text: GREATEST_TEXT, plan: greatestPlan },
  { text: COUNT_TEXT, plan: countPlan },
];
