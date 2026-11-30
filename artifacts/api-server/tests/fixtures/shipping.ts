import type { Plan } from "../../src/lib/tutor/plan";

// Authored material for the shipping regressions: a function exercise, a class exercise and a class
// follow-up. The plans stand in for model output; the drafts are synthetic student work.
const base = {
  stated_language: "",
  ambiguity: null,
  alternatives: [],
  scaling: null,
  constraints: [],
} as const;
const call = (
  args: string,
  expected: string,
  purpose: string,
  source: "statement" | "derived" = "derived",
) => ({ args, expected, purpose, source });
const scene = (
  setup: string[],
  observe: string,
  value: string,
  purpose: string,
) => ({
  source: "derived" as const,
  purpose,
  scenario: { setup, observe, expectation: { kind: "json" as const, value } },
});

export const WARM_SPELL = {
  text: "Write longest_warm_spell(readings, threshold) that returns the length of the longest run of consecutive readings strictly above threshold. A reading equal to or below the threshold interrupts the run. An empty list returns 0.\nExample: longest_warm_spell([21, 25, 19, 24, 26, 27], 20) returns 3.",
  plan: {
    ...base,
    title: "Longest warm spell",
    language: "python",
    summary:
      "A list of readings and a threshold go in. The length of the longest unbroken stretch of readings above the threshold comes out.",
    entry: { name: "longest_warm_spell", params: ["readings", "threshold"] },
    reference:
      "def longest_warm_spell(readings, threshold):\n    best = run = 0\n    for reading in readings:\n        if reading > threshold:\n            run += 1\n            best = max(best, run)\n        else:\n            run = 0\n    return best\n",
    oracle:
      "def longest_warm_spell(readings, threshold):\n    best = 0\n    for i in range(len(readings)):\n        for j in range(i, len(readings)):\n            if all(r > threshold for r in readings[i:j + 1]):\n                best = max(best, j - i + 1)\n    return best\n",
    cases: [
      call(
        "([21, 25, 19, 24, 26, 27], 20)",
        "3",
        "the assignment's example",
        "statement",
      ),
      call("([], 10)", "0", "empty list"),
      call("([5, 5, 5], 5)", "0", "equal readings do not count"),
      call(
        "([9, 8, 1, 7], 5)",
        "2",
        "separates the longest run from the total above the threshold",
      ),
      call("([6, 7, 8], 5)", "3", "every reading qualifies"),
      call("([1, 9, 1, 9, 9], 5)", "2", "the longest run comes last"),
      call("([9], 5)", "1", "single qualifying reading"),
      call("([3, 4], 5)", "0", "no reading qualifies"),
    ],
    compare: "exact",
    concept: {
      name: "A streak ends when it is interrupted",
      explanation:
        "A streak counts things in a row. If a team wins, wins, loses, wins, its longest winning streak is 2, although it won 3 games in total.",
    },
    footholds: [
      "Work out the answer by hand for [9, 8, 1, 7] with threshold 5.",
    ],
    steps: [
      {
        action:
          "Keep the length of the current run and the best run seen so far.",
        code: "best = run = 0",
        why: "The answer is the best run, which can end before the list does.",
        contains_answer: false,
      },
      {
        action:
          "Extend the run on a qualifying reading; otherwise the run starts over.",
        code: "for reading in readings:\n    if reading > threshold:\n        run += 1\n        best = max(best, run)\n    else:\n        run = 0\nreturn best",
        why: "A reading at or below the threshold interrupts the run.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "end-the-run",
        name: "ending the current run at an interruption",
        description:
          "A reading at or below the threshold must start the count again.",
      },
      {
        id: "keep-the-best",
        name: "remembering the best run",
        description: "The longest run may not be the last one.",
      },
    ],
  } satisfies Plan as Plan,
  drafts: {
    countsAll:
      "def longest_warm_spell(readings, threshold):\n    count = 0\n    for reading in readings:\n        if reading > threshold:\n            count += 1\n    return count\n",
    correct:
      "def longest_warm_spell(readings, threshold):\n    longest = 0\n    current = 0\n    for reading in readings:\n        if reading > threshold:\n            current += 1\n            if current > longest:\n                longest = current\n        else:\n            current = 0\n    return longest\n",
  },
};

const stampReference =
  "class StampCard:\n    def __init__(self, size):\n        self.size = size\n        self.count = 0\n    def stamp(self):\n        if self.count < self.size:\n            self.count += 1\n    def redeem(self):\n        if self.count == self.size:\n            self.count = 0\n            return True\n        return False\n    def remaining(self):\n        return self.size - self.count\n";
export const STAMP_CARD = {
  text: "Implement a class StampCard(size). stamp() adds one stamp unless the card is already full. redeem() returns True and empties the card when the card is full; otherwise it returns False and leaves the card alone. remaining() returns how many stamps are still needed to fill the card.\nExample: a card of size 2 that is stamped twice and redeemed has remaining() equal to 2.",
  plan: {
    ...base,
    title: "Stamp card",
    language: "python",
    summary:
      "A card of a given size collects stamps. Redeeming works only on a full card and empties it.",
    entry: { name: "StampCard", kind: "class", params: ["size"] },
    required_operations: ["StampCard", "stamp", "redeem", "remaining"],
    reference: stampReference,
    oracle:
      "class StampCard:\n    def __init__(self, size):\n        self.size = size\n        self.stamps = []\n    def stamp(self):\n        if len(self.stamps) != self.size:\n            self.stamps.append(1)\n    def redeem(self):\n        full = len(self.stamps) == self.size\n        if full:\n            self.stamps = []\n        return full\n    def remaining(self):\n        return self.size - len(self.stamps)\n",
    cases: [
      scene(
        ["card = StampCard(2)", "card.stamp()"],
        "card.remaining()",
        "1",
        "one stamp on a new card",
      ),
      scene(
        [
          "card = StampCard(2)",
          "card.stamp()",
          "card.stamp()",
          "card.redeem()",
        ],
        "card.remaining()",
        "2",
        "a full card is emptied by redeeming",
      ),
      scene(
        ["card = StampCard(2)", "card.stamp()", "card.stamp()"],
        "card.redeem()",
        "true",
        "a full card redeems",
      ),
      scene(
        ["card = StampCard(2)", "card.stamp()"],
        "card.redeem()",
        "false",
        "a partly filled card does not redeem",
      ),
      scene(
        ["card = StampCard(2)", "card.stamp()", "card.redeem()"],
        "card.remaining()",
        "1",
        "a failed redemption leaves the card alone",
      ),
      scene(
        ["card = StampCard(2)", "card.stamp()", "card.stamp()", "card.stamp()"],
        "card.remaining()",
        "0",
        "a full card takes no more stamps",
      ),
    ],
    compare: "exact",
    concept: {
      name: "An action that changes state only when it succeeds",
      explanation:
        "A vending machine gives a drink and lowers its stock only when enough money was put in. If the money is short, nothing changes.",
    },
    footholds: [
      "Write down what the card should hold after two stamps and one redemption.",
    ],
    steps: [
      {
        action: "Store the size and a count of stamps.",
        code: "self.size = size\nself.count = 0",
        why: "Every method reads or changes the count.",
        contains_answer: false,
      },
      {
        action: "Redeem only a full card, and empty it when that happens.",
        code: "if self.count == self.size:\n    self.count = 0\n    return True\nreturn False",
        why: "Success and the change to the card go together.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "empty-on-success",
        name: "emptying the card when a redemption succeeds",
        description: "A successful redemption must also change the card.",
      },
      {
        id: "leave-on-failure",
        name: "leaving the card alone when a redemption fails",
        description: "A failed redemption changes nothing.",
      },
    ],
  } satisfies Plan as Plan,
  drafts: {
    noReset: stampReference.replace("            self.count = 0\n", ""),
    correct: stampReference,
  },
};

const tankReference =
  "class WaterTank:\n    def __init__(self, capacity):\n        self.capacity = capacity\n        self.liters = 0\n    def pour(self, amount):\n        added = min(amount, self.capacity - self.liters)\n        self.liters += added\n        return added\n    def flush(self):\n        if self.liters == self.capacity:\n            self.liters = 0\n            return True\n        return False\n    def level(self):\n        return self.liters\n";
export const TANK_FOLLOW_UP = {
  variant: {
    title: "Water tank",
    prompt:
      "Implement a class WaterTank(capacity). pour(amount) adds water but never beyond the capacity, and returns how many liters actually went in. flush() works only on a completely full tank: it returns True and the tank becomes empty; on any other tank it returns False and the water stays. level() returns the liters currently in the tank.\nExample: a tank of capacity 5 after pour(3), pour(4) and flush() has level() equal to 0.",
    same: "A state change that must accompany a successful action.",
    changed:
      "Amounts instead of single units, a returned quantity, a different setting.",
    shortcut:
      "flush reports whether the tank is full but never changes the water.",
    shortcut_code: tankReference.replace("            self.liters = 0\n", ""),
    new_prerequisites: [] as string[],
  },
  plan: {
    ...base,
    title: "Water tank",
    language: "python",
    summary:
      "A tank with a capacity takes water up to its limit and can be flushed only when full.",
    entry: { name: "WaterTank", kind: "class", params: ["capacity"] },
    required_operations: ["WaterTank", "pour", "flush", "level"],
    reference: tankReference,
    oracle:
      "class WaterTank:\n    def __init__(self, capacity):\n        self.capacity = capacity\n        self.free = capacity\n    def pour(self, amount):\n        added = amount if amount <= self.free else self.free\n        self.free -= added\n        return added\n    def flush(self):\n        if self.free:\n            return False\n        self.free = self.capacity\n        return True\n    def level(self):\n        return self.capacity - self.free\n",
    cases: [
      scene(
        ["tank = WaterTank(5)", "tank.pour(3)", "tank.pour(4)", "tank.flush()"],
        "tank.level()",
        "0",
        "a full tank is emptied by flushing",
      ),
      scene(
        ["tank = WaterTank(5)", "tank.pour(3)"],
        "tank.pour(4)",
        "2",
        "pouring stops at the capacity",
      ),
      scene(
        ["tank = WaterTank(5)", "tank.pour(3)"],
        "tank.flush()",
        "false",
        "a partly filled tank does not flush",
      ),
      scene(
        ["tank = WaterTank(5)", "tank.pour(3)", "tank.flush()"],
        "tank.level()",
        "3",
        "a failed flush keeps the water",
      ),
      scene(
        ["tank = WaterTank(4)", "tank.pour(4)"],
        "tank.flush()",
        "true",
        "a full tank flushes",
      ),
      scene(
        ["tank = WaterTank(4)"],
        "tank.level()",
        "0",
        "a new tank is empty",
      ),
    ],
    compare: "exact",
    concept: {
      name: "An action that changes state only when it succeeds",
      explanation:
        "A turnstile lets one person through and locks again only after a valid ticket.",
    },
    footholds: ["Write down the level after each call in the example."],
    steps: [
      {
        action: "Write the complete class.",
        code: tankReference,
        why: "Each method reads or changes the stored liters.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "empty-on-success",
        name: "emptying the tank when a flush succeeds",
        description: "A successful flush must also change the tank.",
      },
    ],
  } satisfies Plan as Plan,
};
