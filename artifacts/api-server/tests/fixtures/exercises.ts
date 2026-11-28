import type { Plan } from "../../src/lib/tutor/plan";

// Authored evaluation material. The plans stand in for what the model would return at intake; the
// drafts are synthetic student work. None of this is imported by production code.
type Exercise = {
  key: string;
  match: RegExp;
  text: string;
  plan: Plan;
  drafts: Record<string, string>;
};
const base = {
  stated_language: "",
  ambiguity: null,
  alternatives: [],
  scaling: null,
} as const;
const c = (
  args: string,
  expected: string,
  purpose: string,
  source: "statement" | "derived" = "derived",
) => ({ args, expected, purpose, source });

const boundary: Exercise = {
  key: "boundary",
  match: /first_last\(/,
  text: "Given a nondecreasing list of integers values and an integer target, write first_last(values, target) that returns the zero-based indices of the first and last occurrence of target as a pair (first, last). Return (-1, -1) if the target is absent. The list may be empty. Your function must run in O(log n) time in the worst case for nonempty lists.\nExample: first_last([1, 3, 3, 3, 9], 3) returns (1, 3).",
  plan: {
    ...base,
    title: "First and last position of a target",
    language: "python",
    summary:
      "A sorted list and a target go in. A pair of positions comes out: where the target first appears and where it last appears, or (-1, -1) when it does not appear.",
    constraints: [
      {
        text: "The list is nondecreasing and may be empty.",
        kind: "domain",
        source: "stated",
        bound: "none",
      },
      {
        text: "Return (-1, -1) when the target is absent.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
      {
        text: "Worst-case O(log n) time for nonempty lists.",
        kind: "time",
        source: "stated",
        bound: "log",
      },
    ],
    entry: { name: "first_last", params: ["values", "target"] },
    reference:
      "def first_last(values, target):\n    def lower(x):\n        lo, hi = 0, len(values)\n        while lo < hi:\n            mid = (lo + hi) // 2\n            if values[mid] < x:\n                lo = mid + 1\n            else:\n                hi = mid\n        return lo\n    first = lower(target)\n    if first == len(values) or values[first] != target:\n        return (-1, -1)\n    return (first, lower(target + 1) - 1)\n",
    oracle:
      "def first_last(values, target):\n    hits = [i for i, v in enumerate(values) if v == target]\n    return (hits[0], hits[-1]) if hits else (-1, -1)\n",
    alternatives: [
      {
        approach:
          "Two separate binary searches, one that keeps going left after a match and one that keeps going right.",
        acceptable: true,
        reason: "Each is logarithmic and finds one boundary.",
      },
      {
        approach:
          "Binary search for any match, then walk outwards over the equal entries.",
        acceptable: false,
        reason:
          "Correct positions, but linear when many entries equal the target.",
      },
      {
        approach: "Scan the whole list.",
        acceptable: false,
        reason: "Correct positions, but linear time.",
      },
    ],
    cases: [
      c(
        "([1, 3, 3, 3, 9], 3)",
        "(1, 3)",
        "the assignment's example",
        "statement",
      ),
      c("([], 5)", "(-1, -1)", "empty list"),
      c("([4], 4)", "(0, 0)", "single entry equal to the target"),
      c("([4], 5)", "(-1, -1)", "single entry, target absent"),
      c("([2, 2, 2, 2], 2)", "(0, 3)", "every entry equals the target"),
      c("([1, 2, 4, 5], 3)", "(-1, -1)", "target absent between two values"),
      c("([3, 3, 5, 7, 7], 3)", "(0, 1)", "duplicates at the left edge"),
      c("([3, 3, 5, 7, 7], 7)", "(3, 4)", "duplicates at the right edge"),
      c(
        "([1, 2, 3, 4, 5, 6, 7, 7], 7)",
        "(6, 7)",
        "separates any match from the boundary",
      ),
      c("([5, 6, 7], 1)", "(-1, -1)", "target below every entry"),
    ],
    compare: "sequence",
    scaling: { args: "([7] * n, 7)", sizes: [1000, 8000, 64000] },
    concept: {
      name: "A boundary, not just a match",
      explanation:
        "The first occurrence of something is the earliest place it appears. In the word 'banana' the letter 'a' occurs at positions 1, 3 and 5; its first occurrence is position 1 and its last is position 5. Finding some 'a' is easier than finding the first one: you also have to know that nothing equal comes before it.",
    },
    footholds: [
      "Take [2, 4, 4, 4, 6] and target 4. Which positions should come back? Write them down before thinking about code.",
      "Suppose you look at the middle entry and it equals the target. What do you know about the first occurrence, and what do you still not know?",
    ],
    steps: [
      {
        action:
          "Search for the first position whose value is not less than the target, halving the range each time.",
        code: "lo, hi = 0, len(values)\nwhile lo < hi:\n    mid = (lo + hi) // 2\n    if values[mid] < target:\n        lo = mid + 1\n    else:\n        hi = mid",
        why: "When the middle value is at least the target the answer is at mid or to its left, so the range keeps the boundary and still halves.",
        contains_answer: false,
      },
      {
        action:
          "Check that the position found really holds the target; otherwise the target is absent.",
        code: "if lo == len(values) or values[lo] != target:\n    return (-1, -1)",
        why: "The search finds where the target would start, whether or not it is there.",
        contains_answer: false,
      },
      {
        action:
          "Run the same search for the first position greater than the target and step back one.",
        code: "return (first, lower(target + 1) - 1)",
        why: "The last occurrence sits just before the first larger value.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "keep-searching-after-match",
        name: "continuing past a match to reach the boundary",
        description:
          "A matching middle entry is not yet the first or last occurrence; the search must continue on one side.",
      },
      {
        id: "absent-target",
        name: "detecting an absent target",
        description:
          "The boundary position must be checked before it is reported.",
      },
      {
        id: "logarithmic-bound",
        name: "keeping every phase logarithmic",
        description: "Walking over equal entries breaks the time limit.",
      },
    ],
  },
  drafts: {
    midpoint:
      "def first_last(values, target):\n    lo, hi = 0, len(values) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if values[mid] == target:\n            return (mid, mid)\n        if values[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return (-1, -1)\n",
    outward:
      "def first_last(values, target):\n    lo, hi = 0, len(values) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if values[mid] == target:\n            first = last = mid\n            while first > 0 and values[first - 1] == target:\n                first -= 1\n            while last < len(values) - 1 and values[last + 1] == target:\n                last += 1\n            return (first, last)\n        if values[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return (-1, -1)\n",
    linear:
      "def first_last(values, target):\n    first = last = -1\n    for i, v in enumerate(values):\n        if v == target:\n            if first == -1:\n                first = i\n            last = i\n    return (first, last)\n",
    twoSearches:
      "def first_last(values, target):\n    def edge(go_left):\n        lo, hi, found = 0, len(values) - 1, -1\n        while lo <= hi:\n            mid = (lo + hi) // 2\n            if values[mid] == target:\n                found = mid\n                if go_left:\n                    hi = mid - 1\n                else:\n                    lo = mid + 1\n            elif values[mid] < target:\n                lo = mid + 1\n            else:\n                hi = mid - 1\n        return found\n    return (edge(True), edge(False))\n",
    bisect:
      "import bisect\n\ndef first_last(values, target):\n    left = bisect.bisect_left(values, target)\n    if left == len(values) or values[left] != target:\n        return (-1, -1)\n    return (left, bisect.bisect_right(values, target) - 1)\n",
    syntaxError: "def first_last(values, target)\n    return (-1, -1)\n",
  },
};

const staircase: Exercise = {
  key: "staircase",
  match: /count_ways\(/,
  text: "Count the ways to climb from the ground (step 0) to step n, taking 1 or 2 steps at a time and never landing on a closed step. Write count_ways(n, closed), where closed is a set of closed positive step numbers. 0 <= n <= 500. The ground is always open, and standing on the ground with no moves counts as one way, so count_ways(0, set()) is 1. If step n itself is closed the answer is 0. Your function must run in O(n) time, assuming set membership and arithmetic take constant time.\nExample: count_ways(4, {2}) returns 1.",
  plan: {
    ...base,
    title: "Ways up a staircase with closed steps",
    language: "python",
    summary:
      "A step number n and a set of closed steps go in. One number comes out: how many different sequences of 1-steps and 2-steps reach step n without touching a closed step.",
    constraints: [
      {
        text: "0 <= n <= 500; the ground is open; closed holds positive step numbers.",
        kind: "domain",
        source: "stated",
        bound: "none",
      },
      {
        text: "Zero moves on the ground counts as one way; a closed destination gives 0.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
      {
        text: "O(n) time with constant-time set membership and arithmetic.",
        kind: "time",
        source: "stated",
        bound: "linear",
      },
    ],
    entry: { name: "count_ways", params: ["n", "closed"] },
    reference:
      "def count_ways(n, closed):\n    ways = [0] * (n + 1)\n    ways[0] = 1\n    for step in range(1, n + 1):\n        if step in closed:\n            continue\n        ways[step] = ways[step - 1] + (ways[step - 2] if step >= 2 else 0)\n    return ways[n]\n",
    oracle:
      "def count_ways(n, closed):\n    def go(step):\n        if step in closed or step > n:\n            return 0\n        if step == n:\n            return 1\n        return go(step + 1) + go(step + 2)\n    return go(0)\n",
    alternatives: [
      {
        approach:
          "A recursive function that remembers answers it has already computed.",
        acceptable: true,
        reason: "Each step is solved once.",
      },
      {
        approach: "Two running variables instead of a list.",
        acceptable: true,
        reason: "Same recurrence with less memory.",
      },
      {
        approach: "Plain recursion without remembering answers.",
        acceptable: false,
        reason:
          "Correct counts, but it recomputes the same steps and takes exponential time.",
      },
    ],
    cases: [
      c("(4, {2})", "1", "the assignment's example", "statement"),
      c("(0, set())", "1", "the empty path counts", "statement"),
      c("(1, set())", "1", "one step"),
      c("(2, set())", "2", "two ways to step 2"),
      c("(5, set())", "8", "no closed steps"),
      c("(3, {3})", "0", "closed destination"),
      c("(5, {1, 2})", "0", "both first moves blocked"),
      c("(6, {3})", "4", "a closed step in the middle"),
      c("(2, {1})", "1", "only the 2-step works"),
      c("(10, set())", "89", "larger open staircase"),
      c("(7, {2, 5})", "1", "two closed steps"),
    ],
    compare: "exact",
    scaling: { args: "(n, set())", sizes: [10, 18, 26] },
    concept: {
      name: "Building an answer from smaller answers",
      explanation:
        "Some counts can be built from counts of smaller versions of the same question. Example from a different setting: the number of ways to tile a 2-by-n strip with dominoes depends only on the number of ways to tile the two shorter strips that remain after placing the first piece.",
    },
    footholds: [
      "Work out the answer by hand for n = 3 with no closed steps by listing the sequences of moves.",
      "To land on step 5 your last move was a 1-step or a 2-step. Where were you just before, in each case?",
    ],
    steps: [
      {
        action: "Record one way to be on the ground.",
        code: "ways = [0] * (n + 1)\nways[0] = 1",
        why: "Doing nothing is the single way to stand at step 0.",
        contains_answer: false,
      },
      {
        action:
          "For each open step, add the ways to reach the step one below and the step two below.",
        code: "for step in range(1, n + 1):\n    if step in closed:\n        continue\n    ways[step] = ways[step - 1] + (ways[step - 2] if step >= 2 else 0)",
        why: "Every path to a step ends with a 1-step or a 2-step, and a closed step keeps zero ways.",
        contains_answer: false,
      },
      {
        action: "Return the count stored for step n.",
        code: "return ways[n]",
        why: "Each step was computed once from earlier steps.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "empty-path-base-case",
        name: "counting the empty path as one way",
        description: "The ground must contribute 1 for the recurrence to work.",
      },
      {
        id: "reuse-subresults",
        name: "computing each step's count once",
        description:
          "Without remembering sub-results the same steps are recomputed exponentially often.",
      },
      {
        id: "closed-step-zero",
        name: "giving closed steps zero ways",
        description:
          "A closed step, including the destination, contributes nothing.",
      },
    ],
  },
  drafts: {
    memo: "def count_ways(n, closed):\n    seen = {}\n    def go(step):\n        if step < 0 or step in closed:\n            return 0\n        if step == 0:\n            return 1\n        if step not in seen:\n            seen[step] = go(step - 1) + go(step - 2)\n        return seen[step]\n    return go(n)\n",
    twoVars:
      "def count_ways(n, closed):\n    before, here = 0, 1\n    for step in range(1, n + 1):\n        nxt = 0 if step in closed else before + here\n        before, here = here, nxt\n    return here\n",
    slow: "def count_ways(n, closed):\n    if n < 0 or n in closed:\n        return 0\n    if n == 0:\n        return 1\n    return count_ways(n - 1, closed) + count_ways(n - 2, closed)\n",
    closedDestination:
      "def count_ways(n, closed):\n    ways = [0] * (n + 2)\n    ways[0] = 1\n    for step in range(1, n + 1):\n        ways[step] = ways[step - 1] + (ways[step - 2] if step >= 2 else 0)\n        if step in closed and step != n:\n            ways[step] = 0\n    return ways[n]\n",
    noBase:
      "def count_ways(n, closed):\n    if n in closed:\n        return 0\n    return count_ways(n - 1, closed) + count_ways(n - 2, closed)\n",
  },
};

const GRAPH =
  "{'S': ['A', 'B'], 'A': ['C'], 'C': ['X'], 'B': ['X'], 'X': ['Y'], 'Y': []}";
const campus: Exercise = {
  key: "campus",
  match: /reachable\(/,
  text: "A campus map is a dictionary that maps each room name to the list of rooms you can walk to directly from it through a one-way corridor. Write reachable(campus, start, k) that returns the set of rooms you can reach from start using at most k corridors. The start room counts. k >= 0, every room that appears as a neighbour is also a key, and the map may contain cycles. The order of the result does not matter.\nExample: reachable({'A': ['B'], 'B': ['C'], 'C': ['A']}, 'A', 1) returns {'A', 'B'}.",
  plan: {
    ...base,
    title: "Rooms within k corridors",
    language: "python",
    summary:
      "A map of one-way corridors, a starting room and a number k go in. The set of rooms that can be reached by walking through at most k corridors comes out, including the start.",
    constraints: [
      {
        text: "k >= 0; every neighbour is a key; the map may contain cycles.",
        kind: "domain",
        source: "stated",
        bound: "none",
      },
      {
        text: "The start room is included; order does not matter.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
    ],
    entry: { name: "reachable", params: ["campus", "start", "k"] },
    reference:
      "def reachable(campus, start, k):\n    seen = {start}\n    frontier = [start]\n    for _ in range(k):\n        nxt = []\n        for room in frontier:\n            for other in campus[room]:\n                if other not in seen:\n                    seen.add(other)\n                    nxt.append(other)\n        frontier = nxt\n    return seen\n",
    oracle:
      "def reachable(campus, start, k):\n    found = set()\n    def walk(room, left):\n        found.add(room)\n        if left > 0:\n            for other in campus[room]:\n                walk(other, left - 1)\n    walk(start, k)\n    return found\n",
    alternatives: [
      {
        approach:
          "Depth-first search that remembers the most corridors left when each room was last visited and revisits when it arrives with more.",
        acceptable: true,
        reason: "A shorter route found later is still explored.",
      },
      {
        approach:
          "Depth-first search that marks a room visited forever the first time it is reached.",
        acceptable: false,
        reason:
          "A room first reached by a long route is never explored again from a shorter one.",
      },
    ],
    cases: [
      c(
        "({'A': ['B'], 'B': ['C'], 'C': ['A']}, 'A', 1)",
        "{'A', 'B'}",
        "the assignment's example",
        "statement",
      ),
      c(
        `(${GRAPH}, 'S', 3)`,
        "{'S', 'A', 'B', 'C', 'X', 'Y'}",
        "two routes of different length to the same room",
      ),
      c(
        `(${GRAPH}, 'S', 2)`,
        "{'S', 'A', 'B', 'C', 'X'}",
        "limit stops one short of Y",
      ),
      c(`(${GRAPH}, 'S', 0)`, "{'S'}", "k = 0 gives only the start"),
      c("({'A': ['A']}, 'A', 5)", "{'A'}", "self loop"),
      c(
        "({'A': ['B'], 'B': ['A']}, 'A', 10)",
        "{'A', 'B'}",
        "cycle with a large limit",
      ),
      c(
        "({'A': [], 'B': ['A']}, 'A', 3)",
        "{'A'}",
        "edge direction: B is not reachable from A",
      ),
      c(`(${GRAPH}, 'B', 1)`, "{'B', 'X'}", "start in the middle"),
    ],
    compare: "unordered",
    concept: {
      name: "Distance in steps",
      explanation:
        "The number of corridors is a distance. On a bus map, the stops within two rides of yours are your own stop, the stops one ride away, and the stops one more ride from those. A stop can be reachable by a long route and by a short one; what matters is the shortest.",
    },
    footholds: [
      "On the example map, list the rooms reachable with k = 0, then k = 1, then k = 2.",
      "If you reach a room with one corridor left, and later reach it again with three left, does the second visit matter?",
    ],
    steps: [
      {
        action:
          "Start with the set containing only the start room, and a frontier holding it.",
        code: "seen = {start}\nfrontier = [start]",
        why: "With zero corridors only the start is reachable.",
        contains_answer: false,
      },
      {
        action:
          "Repeat k times: move from every room in the frontier to its unseen neighbours, which become the next frontier.",
        code: "for _ in range(k):\n    nxt = []\n    for room in frontier:\n        for other in campus[room]:\n            if other not in seen:\n                seen.add(other)\n                nxt.append(other)\n    frontier = nxt",
        why: "Exploring one corridor at a time reaches every room first by its shortest route, so marking it seen is safe.",
        contains_answer: false,
      },
      {
        action: "Return the set of rooms seen.",
        code: "return seen",
        why: "After k rounds it holds exactly the rooms within k corridors.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "shortest-arrival",
        name: "making sure a room is explored from its shortest arrival",
        description:
          "Marking a room visited on a long route must not block a later, shorter route.",
      },
      {
        id: "count-corridors",
        name: "tracking how many corridors remain",
        description:
          "The limit k applies to path length, not to the number of rooms.",
      },
    ],
  },
  drafts: {
    visitedForever:
      "def reachable(campus, start, k):\n    seen = set()\n    def walk(room, left):\n        if room in seen:\n            return\n        seen.add(room)\n        if left > 0:\n            for other in campus[room]:\n                walk(other, left - 1)\n    walk(start, k)\n    return seen\n",
    bestLeft:
      "def reachable(campus, start, k):\n    best = {}\n    def walk(room, left):\n        if best.get(room, -1) >= left:\n            return\n        best[room] = left\n        if left > 0:\n            for other in campus[room]:\n                walk(other, left - 1)\n    walk(start, k)\n    return set(best)\n",
    listResult:
      "def reachable(campus, start, k):\n    level = [start]\n    found = [start]\n    for _ in range(k):\n        nxt = []\n        for room in level:\n            for other in campus[room]:\n                if other not in found:\n                    found.append(other)\n                    nxt.append(other)\n        level = nxt\n    return found\n",
  },
};

const pairs: Exercise = {
  key: "pairs",
  match: /pair_with_sum\(/,
  text: "values is a list of integers sorted in nondecreasing order. Write pair_with_sum(values, total) that returns the zero-based positions (i, j), with i < j, of two entries that add up to total. You may not use the same position twice, but two different positions may hold equal values. If several pairs exist, return the one with the smallest i, and among those the one with the largest j. Return (-1, -1) if there is no pair. Your function must run in O(n) time.\nExample: pair_with_sum([1, 2, 4, 7], 6) returns (1, 2).",
  plan: {
    ...base,
    title: "Two positions that add up to a total",
    language: "python",
    summary:
      "A sorted list and a total go in. A pair of positions comes out, not the values: the positions of two different entries whose values add up to the total, or (-1, -1).",
    constraints: [
      {
        text: "Positions, not values; i < j; the same position may not be used twice.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
      {
        text: "Smallest i, then largest j, when several pairs exist.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
      { text: "O(n) time.", kind: "time", source: "stated", bound: "linear" },
    ],
    entry: { name: "pair_with_sum", params: ["values", "total"] },
    reference:
      "def pair_with_sum(values, total):\n    lo, hi = 0, len(values) - 1\n    while lo < hi:\n        s = values[lo] + values[hi]\n        if s == total:\n            return (lo, hi)\n        if s < total:\n            lo += 1\n        else:\n            hi -= 1\n    return (-1, -1)\n",
    oracle:
      "def pair_with_sum(values, total):\n    for i in range(len(values)):\n        for j in range(len(values) - 1, i, -1):\n            if values[i] + values[j] == total:\n                return (i, j)\n    return (-1, -1)\n",
    alternatives: [
      {
        approach: "Try every pair of positions.",
        acceptable: false,
        reason: "Correct, but quadratic time.",
      },
    ],
    cases: [
      c("([1, 2, 4, 7], 6)", "(1, 2)", "the assignment's example", "statement"),
      c("([2, 2, 3], 4)", "(0, 1)", "equal values at different positions"),
      c("([1, 2, 5], 4)", "(-1, -1)", "2 + 2 would reuse one position"),
      c("([], 3)", "(-1, -1)", "empty list"),
      c("([5], 10)", "(-1, -1)", "single entry"),
      c("([1, 3, 3, 5], 6)", "(0, 3)", "smallest i wins over the pair of 3s"),
      c("([1, 1, 1, 1], 2)", "(0, 3)", "largest j for the smallest i"),
      c("([-3, 0, 3, 8], 0)", "(0, 2)", "negative values"),
      c("([1, 2, 3], 10)", "(-1, -1)", "no pair"),
    ],
    compare: "sequence",
    scaling: { args: "(list(range(n)), -5)", sizes: [100, 400, 1600] },
    concept: {
      name: "Positions and values",
      explanation:
        "A position says where something is; a value says what is there. In the row of seats 'D, A, C', the value 'A' is at position 1. A question that asks for positions wants 1, not 'A'.",
    },
    footholds: [
      "For [1, 2, 4, 7] and total 6, write the two values that work, then write where they are.",
      "The list is sorted. If the smallest and largest entries add up to too much, which of the two can never be part of a pair?",
    ],
    steps: [
      {
        action: "Point at both ends of the list.",
        code: "lo, hi = 0, len(values) - 1",
        why: "The smallest and largest values bound every possible sum.",
        contains_answer: false,
      },
      {
        action:
          "Compare the sum at the two pointers with the total and move one pointer inwards.",
        code: "while lo < hi:\n    s = values[lo] + values[hi]\n    if s == total:\n        return (lo, hi)\n    if s < total:\n        lo += 1\n    else:\n        hi -= 1",
        why: "If the sum is too small the left value cannot pair with anything, and if too large the right value cannot.",
        contains_answer: true,
      },
      {
        action: "Report no pair when the pointers meet.",
        code: "return (-1, -1)",
        why: "Every position has been ruled out.",
        contains_answer: false,
      },
    ],
    decisions: [
      {
        id: "discard-an-end",
        name: "ruling out one end after each comparison",
        description:
          "Sortedness lets one comparison eliminate an entry for good.",
      },
      {
        id: "positions-not-values",
        name: "returning positions rather than values",
        description: "The output convention asks where the entries are.",
      },
    ],
  },
  drafts: {
    values:
      "def pair_with_sum(values, total):\n    lo, hi = 0, len(values) - 1\n    while lo < hi:\n        s = values[lo] + values[hi]\n        if s == total:\n            return (values[lo], values[hi])\n        if s < total:\n            lo += 1\n        else:\n            hi -= 1\n    return (-1, -1)\n",
    reuse:
      "def pair_with_sum(values, total):\n    lo, hi = 0, len(values) - 1\n    while lo <= hi:\n        s = values[lo] + values[hi]\n        if s == total:\n            return (lo, hi)\n        if s < total:\n            lo += 1\n        else:\n            hi -= 1\n    return (-1, -1)\n",
    quadratic:
      "def pair_with_sum(values, total):\n    for i in range(len(values)):\n        for j in range(len(values) - 1, i, -1):\n            if values[i] + values[j] == total:\n                return (i, j)\n    return (-1, -1)\n",
  },
};

const merge: Exercise = {
  key: "merge",
  match: /merge3\(/,
  text: "Write merge3(a, b, c) that takes three lists of integers, each already sorted in nondecreasing order, and returns one nondecreasing list containing every entry of all three. Any of the lists may be empty and they may have different lengths. Do not call sort or sorted. Your function must run in O(n) time, where n is the total number of entries.\nExample: merge3([1, 4], [2], [0, 3, 5]) returns [0, 1, 2, 3, 4, 5].",
  plan: {
    ...base,
    title: "Merge three sorted lists",
    language: "python",
    summary:
      "Three sorted lists go in. One sorted list with all of their entries comes out.",
    constraints: [
      {
        text: "Any list may be empty; lengths may differ.",
        kind: "domain",
        source: "stated",
        bound: "none",
      },
      {
        text: "Do not call sort or sorted.",
        kind: "rule",
        source: "stated",
        bound: "none",
      },
      {
        text: "O(n) time in the total number of entries.",
        kind: "time",
        source: "stated",
        bound: "linear",
      },
    ],
    entry: { name: "merge3", params: ["a", "b", "c"] },
    reference:
      "def merge3(a, b, c):\n    out = []\n    i = j = k = 0\n    while i < len(a) or j < len(b) or k < len(c):\n        best = None\n        if i < len(a):\n            best = a[i]\n        if j < len(b) and (best is None or b[j] < best):\n            best = b[j]\n        if k < len(c) and (best is None or c[k] < best):\n            best = c[k]\n        if i < len(a) and a[i] == best:\n            i += 1\n        elif j < len(b) and b[j] == best:\n            j += 1\n        else:\n            k += 1\n        out.append(best)\n    return out\n",
    oracle:
      "def merge3(a, b, c):\n    out = list(a) + list(b) + list(c)\n    for i in range(1, len(out)):\n        x = out[i]\n        j = i - 1\n        while j >= 0 and out[j] > x:\n            out[j + 1] = out[j]\n            j -= 1\n        out[j + 1] = x\n    return out\n",
    alternatives: [
      {
        approach:
          "Merge two of the lists, then merge the result with the third.",
        acceptable: true,
        reason: "Two linear merges are still linear.",
      },
    ],
    cases: [
      c(
        "([1, 4], [2], [0, 3, 5])",
        "[0, 1, 2, 3, 4, 5]",
        "the assignment's example",
        "statement",
      ),
      c("([], [], [])", "[]", "all empty"),
      c("([], [1], [])", "[1]", "two empty lists"),
      c(
        "([1, 2, 3], [], [])",
        "[1, 2, 3]",
        "leftovers when the others are empty",
      ),
      c("([1, 1], [1], [1, 1, 1])", "[1, 1, 1, 1, 1, 1]", "all equal"),
      c(
        "([5, 6, 7], [1], [2, 3])",
        "[1, 2, 3, 5, 6, 7]",
        "one list runs out first and leftovers remain",
      ),
      c(
        "([1], [2], [3, 4, 5, 6, 7])",
        "[1, 2, 3, 4, 5, 6, 7]",
        "uneven lengths",
      ),
      c("([-2, 9], [-5, 0], [3])", "[-5, -2, 0, 3, 9]", "negative values"),
    ],
    compare: "sequence",
    scaling: {
      args: "(list(range(n)), list(range(n)), list(range(n)))",
      sizes: [100, 400, 1600],
    },
    concept: {
      name: "Taking the smallest front",
      explanation:
        "When several queues are each already in order, the overall next item is always at the front of one of them. Two sorted piles of exam papers can be combined by repeatedly taking whichever top paper comes first alphabetically.",
    },
    footholds: [
      "Merge [1, 4] and [2, 3] by hand, saying at each move which list you took from and why.",
      "When one list runs out, what happens to the entries left in the others?",
    ],
    steps: [
      {
        action: "Keep one position in each list and an output list.",
        code: "out = []\ni = j = k = 0",
        why: "Each position marks the smallest entry not yet taken from its list.",
        contains_answer: false,
      },
      {
        action:
          "While any list has entries left, take the smallest of the available fronts and advance that list.",
        code: "",
        why: "The smallest remaining entry overall is always one of the fronts; a list that has run out simply stops competing.",
        contains_answer: true,
      },
      {
        action: "Return the output list.",
        code: "return out",
        why: "Every entry was taken exactly once, in order.",
        contains_answer: false,
      },
    ],
    decisions: [
      {
        id: "exhausted-lists",
        name: "handling a list that runs out before the others",
        description:
          "The loop must continue until every list is empty, not stop at the first empty one.",
      },
      {
        id: "smallest-front",
        name: "choosing the smallest front among the lists that still have entries",
        description: "Only fronts of non-exhausted lists compete.",
      },
    ],
  },
  drafts: {
    stopsEarly:
      "def merge3(a, b, c):\n    out = []\n    i = j = k = 0\n    while i < len(a) and j < len(b) and k < len(c):\n        m = min(a[i], b[j], c[k])\n        if a[i] == m:\n            i += 1\n        elif b[j] == m:\n            j += 1\n        else:\n            k += 1\n        out.append(m)\n    return out\n",
    pairwise:
      "def merge3(a, b, c):\n    def merge(x, y):\n        out, i, j = [], 0, 0\n        while i < len(x) and j < len(y):\n            if x[i] <= y[j]:\n                out.append(x[i])\n                i += 1\n            else:\n                out.append(y[j])\n                j += 1\n        return out + x[i:] + y[j:]\n    return merge(merge(a, b), c)\n",
  },
};

const debug: Exercise = {
  key: "debug",
  match: /last_negative\(/,
  text: "This function is supposed to return the position of the last negative number in a list, or -1 if there is none, but it gives wrong answers:\n\ndef last_negative(values):\n    for i in range(len(values)):\n        if values[i] < 0:\n            return i\n    return -1\n\nSay what it actually returns for [3, -1, 4, -2], explain the bug, and write a corrected last_negative(values).",
  plan: {
    ...base,
    title: "Repair last_negative",
    language: "python",
    summary:
      "A list of numbers goes in. The position of the last negative number comes out, or -1 when no entry is negative.",
    constraints: [
      {
        text: "Return -1 when there is no negative number.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
    ],
    entry: { name: "last_negative", params: ["values"] },
    reference:
      "def last_negative(values):\n    found = -1\n    for i in range(len(values)):\n        if values[i] < 0:\n            found = i\n    return found\n",
    oracle:
      "def last_negative(values):\n    hits = [i for i in range(len(values)) if values[i] < 0]\n    return hits[-1] if hits else -1\n",
    alternatives: [
      {
        approach:
          "Scan from the right and return at the first negative number.",
        acceptable: true,
        reason: "The first negative from the right is the last one.",
      },
    ],
    cases: [
      c(
        "([3, -1, 4, -2],)",
        "3",
        "the list the assignment asks about",
        "statement",
      ),
      c("([],)", "-1", "empty list"),
      c("([1, 2, 3],)", "-1", "no negative number"),
      c("([-5],)", "0", "single negative"),
      c("([-1, 2, 3],)", "0", "only the first entry is negative"),
      c("([-1, -2, -3],)", "2", "all negative"),
      c("([0, -0.5, 0],)", "1", "zero is not negative"),
    ],
    compare: "exact",
    concept: {
      name: "Return ends the function",
      explanation:
        "A return statement hands back a value and stops the function at once, even inside a loop. A guard who leaves after checking the first door has not checked the others.",
    },
    footholds: [
      "Follow the given function by hand on [3, -1, 4, -2], writing the value of i each time round the loop.",
      "At which moment does the given function stop looking?",
    ],
    steps: [
      {
        action:
          "Remember the position of the latest negative number instead of returning it.",
        code: "found = -1\nfor i in range(len(values)):\n    if values[i] < 0:\n        found = i",
        why: "Returning inside the loop stops at the first negative number; remembering lets later ones replace it.",
        contains_answer: true,
      },
      {
        action: "Return the remembered position after the loop.",
        code: "return found",
        why: "Only after every entry has been seen is the latest negative position the last one.",
        contains_answer: false,
      },
    ],
    decisions: [
      {
        id: "return-inside-loop",
        name: "noticing that return inside a loop ends the search early",
        description:
          "The first match is returned before later entries are examined.",
      },
    ],
  },
  drafts: {
    fixed:
      "def last_negative(values):\n    for i in range(len(values) - 1, -1, -1):\n        if values[i] < 0:\n            return i\n    return -1\n",
    original:
      "def last_negative(values):\n    for i in range(len(values)):\n        if values[i] < 0:\n            return i\n    return -1\n",
    fragment:
      "found = -1\nfor i in range(len(values)):\n    if values[i] < 0:\n        found = i\n",
  },
};

const division: Exercise = {
  key: "division",
  match: /C\+\+/,
  text: "In C++, both a and b are declared as int with a = 7 and b = 2. What is the value of a / b, and why?",
  plan: {
    ...base,
    title: "Integer division in C++",
    language: "text",
    stated_language: "C++",
    summary:
      "Two int values are divided in C++. The answer is the value the expression has and the rule that produces it.",
    constraints: [
      {
        text: "The language is C++ and both operands are int.",
        kind: "domain",
        source: "stated",
        bound: "none",
      },
    ],
    entry: null,
    reference:
      "7 / 2 is 3. With two int operands C++ performs integer division, which discards the fractional part (truncation toward zero).",
    oracle: "",
    cases: [],
    compare: "exact",
    concept: {
      name: "The operand types decide the kind of division",
      explanation:
        "In C++ the same symbol means different operations depending on the operand types. Sharing 7 biscuits between 2 people in whole biscuits gives 3 each; sharing 7.0 litres gives 3.5 each.",
    },
    footholds: [
      "What type does the result of dividing two int values have in C++?",
    ],
    steps: [
      {
        action:
          "Both operands are int, so the division is integer division: 7 / 2 gives 3 and the remainder is discarded.",
        code: "",
        why: "C++ chooses the operation from the operand types and truncates toward zero.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "operand-types",
        name: "reading the operand types before evaluating the division",
        description:
          "int / int truncates; a floating-point operand changes the result.",
      },
    ],
  },
  drafts: {},
};

const ambiguous: Exercise = {
  key: "ambiguous",
  match: /middle\(/,
  text: "Write middle(values) that returns the middle entry of a nonempty list.\nExample: middle([4, 8, 6]) returns 8.",
  plan: {
    ...base,
    title: "Middle entry of a list",
    language: "python",
    summary: "A nonempty list goes in and its middle entry comes out.",
    constraints: [
      {
        text: "The list is nonempty.",
        kind: "domain",
        source: "stated",
        bound: "none",
      },
    ],
    ambiguity: {
      question:
        "For a list with an even number of entries, should middle return the left of the two central entries or the right one?",
      why: "the assignment does not say which entry is the middle of an even-length list.",
    },
    entry: { name: "middle", params: ["values"] },
    reference:
      "def middle(values):\n    return values[(len(values) - 1) // 2]\n",
    oracle:
      "def middle(values):\n    left = list(values)\n    while len(left) > 2:\n        left = left[1:-1]\n    return left[0]\n",
    cases: [
      c("([4, 8, 6],)", "8", "the assignment's example", "statement"),
      c("([5],)", "5", "single entry"),
      c("([1, 2, 3, 4, 5],)", "3", "odd length"),
    ],
    compare: "exact",
    concept: {
      name: "Positions count from zero",
      explanation:
        "In a row of five lockers numbered 0 to 4, the middle locker is number 2.",
    },
    footholds: [
      "What is the position of the middle entry in a list of 3? Of 5?",
    ],
    steps: [
      {
        action: "Index the list at half of its last position.",
        code: "return values[(len(values) - 1) // 2]",
        why: "Integer division finds the central position.",
        contains_answer: true,
      },
    ],
    decisions: [
      {
        id: "middle-position",
        name: "computing the central position from the length",
        description:
          "The position is derived from the length with integer division.",
      },
    ],
  },
  drafts: {
    left: "def middle(values):\n    return values[(len(values) - 1) // 2]\n",
  },
};
const clarified: Exercise = {
  ...ambiguous,
  key: "clarified",
  match: /middle\([\s\S]*Clarification from the student/,
  text: `${ambiguous.text}\n\nClarification from the student. ${ambiguous.plan.ambiguity!.question} the left one`,
  plan: {
    ...ambiguous.plan,
    ambiguity: null,
    cases: [
      ...ambiguous.plan.cases,
      c("([1, 2, 3, 4],)", "2", "even length uses the left central entry"),
      c("([7, 9],)", "7", "two entries"),
    ],
  },
};

const vowels: Exercise = {
  key: "vowels",
  match: /count_vowels\(/,
  text: 'Write a function count_vowels(word) that returns how many vowels the word contains.\nCount a letter if it is one of a, e, i, o, u, in upper or lower case.\nExample: count_vowels("Echo") returns 2.',
  plan: {
    ...base,
    title: "Vowels in a word",
    language: "python",
    summary:
      "A word goes in. The number of its letters that are vowels comes out, counting upper and lower case alike.",
    constraints: [
      {
        text: "Upper and lower case vowels both count.",
        kind: "output",
        source: "stated",
        bound: "none",
      },
    ],
    entry: { name: "count_vowels", params: ["word"] },
    reference:
      'def count_vowels(word):\n    count = 0\n    for ch in word.lower():\n        if ch in "aeiou":\n            count += 1\n    return count\n',
    oracle:
      'def count_vowels(word):\n    return sum(word.count(v) for v in "aeiouAEIOU")\n',
    cases: [
      c('("Echo",)', "2", "the assignment's example", "statement"),
      c('("",)', "0", "empty word"),
      c('("rhythm",)', "0", "no vowels"),
      c('("AEIOU",)', "5", "all upper case"),
      c('("banana",)', "3", "repeated vowel"),
      c('("Sky",)', "0", "y is not counted"),
    ],
    compare: "exact",
    concept: {
      name: "Text comparison is exact",
      explanation:
        '"A" and "a" are different characters. When checking a yes/no reply, "Y" and "y" only match if you treat them alike on purpose.',
    },
    footholds: [
      'Count the vowels in "Echo" by hand, saying what you check for each letter.',
    ],
    steps: [
      {
        action: "Start a counter at zero.",
        code: "count = 0",
        why: "No letters have been examined yet.",
        contains_answer: false,
      },
      {
        action:
          "Visit each character in lower case and add one when it is a vowel.",
        code: 'for ch in word.lower():\n    if ch in "aeiou":\n        count += 1',
        why: 'Lower-casing first makes "E" and "e" count alike.',
        contains_answer: true,
      },
      {
        action: "Return the counter.",
        code: "return count",
        why: "The caller needs the number.",
        contains_answer: false,
      },
    ],
    decisions: [
      {
        id: "case-insensitive",
        name: "treating upper and lower case alike",
        description: "A capital vowel must be counted too.",
      },
    ],
  },
  drafts: {
    lowerOnly:
      'def count_vowels(word):\n    count = 0\n    for ch in word:\n        if ch in "aeiou":\n            count += 1\n    return count\n',
  },
};


// Synthetic exercises for the diagnosis library: one task that can go wrong in two different ways,
// and one with a valid early return that must not be flagged.
const coldest: Exercise = {
  key: "coldest",
  match: /coldest\(/,
  text: "A weather station stores one temperature reading per hour as a list of integers readings. Readings can be negative, zero or positive and the list is never empty. Write coldest(readings) that returns the lowest reading.\nExample: coldest([4, -2, 7]) returns -2.",
  plan: {
    ...base,
    title: "Lowest reading",
    language: "python",
    summary: "A non-empty list of integer readings goes in. The smallest of them comes out.",
    constraints: [
      { text: "Readings can be negative, zero or positive.", kind: "domain", source: "stated", bound: "none" },
      { text: "The list is never empty.", kind: "domain", source: "stated", bound: "none" },
    ],
    entry: { name: "coldest", params: ["readings"] },
    reference:
      "def coldest(readings):\n    lowest = readings[0]\n    for r in readings:\n        if r < lowest:\n            lowest = r\n    return lowest\n",
    oracle: "def coldest(readings):\n    return sorted(readings)[0]\n",
    cases: [
      c("([4, -2, 7],)", "-2", "the stated example", "statement"),
      c("([-3, 0, -8],)", "-8", "ordinary mixed readings"),
      c("([5, 9, 6],)", "5", "every reading is above zero"),
      c("([3],)", "3", "a single positive reading"),
      c("([8, 7, 2],)", "2", "the lowest reading comes last"),
      c("([0, 0],)", "0", "all equal"),
    ],
    compare: "exact",
    concept: {
      name: "A running best needs a starting state",
      explanation:
        "To find the shortest person in a queue you start by remembering the first person, then compare everyone else with whoever you are remembering.",
    },
    footholds: ["Work the example by hand and note what you remember after each reading."],
    steps: [
      { action: "Remember the first reading as the lowest so far.", code: "lowest = readings[0]", why: "The first reading is always a legal answer.", contains_answer: false },
      { action: "Compare every reading with the remembered one and keep the lower.", code: "for r in readings:\n    if r < lowest:\n        lowest = r", why: "Each reading gets one chance to replace the remembered one.", contains_answer: false },
      { action: "Return the remembered reading after the loop.", code: "return lowest", why: "Only after every reading has been compared is it the lowest.", contains_answer: true },
    ],
    decisions: [
      { id: "starting-state", name: "choosing what the lowest-so-far starts as", description: "The start must be right for every allowed list." },
      { id: "answer-after-loop", name: "answering only after every reading was compared", description: "A lower reading can come later." },
    ],
  },
  drafts: {
    zero: "def coldest(readings):\n    lowest = 0\n    for r in readings:\n        if r < lowest:\n            lowest = r\n    return lowest\n",
    early:
      "def coldest(readings):\n    lowest = readings[0]\n    for r in readings:\n        if r < lowest:\n            return r\n    return lowest\n",
    skipsLast:
      "def coldest(readings):\n    lowest = readings[0]\n    for i in range(len(readings) - 1):\n        if readings[i] < lowest:\n            lowest = readings[i]\n    return lowest\n",
    correct:
      "def coldest(readings):\n    lowest = readings[0]\n    for r in readings:\n        if r < lowest:\n            lowest = r\n    return lowest\n",
  },
};
const allPaid: Exercise = {
  key: "allPaid",
  match: /all_paid\(/,
  text: "A club keeps a list balances with one integer per member: the amount that member still owes. Write all_paid(balances) that returns True when no member owes anything (every balance is 0) and False otherwise. An empty list returns True.\nExample: all_paid([0, 0, 5]) returns False.",
  plan: {
    ...base,
    title: "Has every member paid",
    language: "python",
    summary: "A list of amounts owed goes in. True comes out when every amount is 0, otherwise False.",
    constraints: [{ text: "An empty list returns True.", kind: "output", source: "stated", bound: "none" }],
    entry: { name: "all_paid", params: ["balances"] },
    reference: "def all_paid(balances):\n    for b in balances:\n        if b != 0:\n            return False\n    return True\n",
    oracle: "def all_paid(balances):\n    return len([b for b in balances if b != 0]) == 0\n",
    cases: [
      c("([0, 0, 5],)", "False", "the stated example", "statement"),
      c("([0, 0, 0],)", "True", "everyone has paid"),
      c("([],)", "True", "no members"),
      c("([7],)", "False", "one member who owes"),
      c("([3, 0, 0],)", "False", "only the first member owes"),
      c("([0],)", "True", "one member who has paid"),
    ],
    compare: "exact",
    concept: {
      name: "One counterexample settles an every-item question",
      explanation: "To check that every window is closed you can stop at the first open one, but you cannot say yes until you have looked at all of them.",
    },
    footholds: ["Decide by hand for [0, 0, 5] and note which entry settled it."],
    steps: [
      { action: "Look at each balance and answer False at the first one that is not 0.", code: "for b in balances:\n    if b != 0:\n        return False", why: "One unpaid balance is enough for False.", contains_answer: false },
      { action: "Answer True after the loop.", code: "return True", why: "True needs every balance to have been seen.", contains_answer: true },
    ],
    decisions: [{ id: "when-to-answer", name: "deciding when True and when False can be answered", description: "False needs one balance; True needs all of them." }],
  },
  drafts: {
    hasty: "def all_paid(balances):\n    for b in balances:\n        if b == 0:\n            return True\n    return False\n",
    correct: "def all_paid(balances):\n    for b in balances:\n        if b != 0:\n            return False\n    return True\n",
  },
};

// More specific patterns come first so a clarified problem does not match its ambiguous original.
export const EXERCISES: Exercise[] = [
  clarified,
  boundary,
  staircase,
  campus,
  pairs,
  merge,
  debug,
  division,
  ambiguous,
  vowels,
  coldest,
  allPaid,
];
export const exercise = (key: string) => EXERCISES.find((e) => e.key === key)!;
export const exerciseFor = (text: string) =>
  EXERCISES.find((e) => e.match.test(text)) ?? null;

// A follow-up proposal for the boundary problem, as the model might return it, with deliberately broken variants.
const capacityPlan: Plan = {
  ...base,
  title: "Smallest machine setting that passes",
  language: "python",
  summary:
    "A list of pass/fail results for machine settings in increasing order goes in. The position of the first passing setting comes out, or -1.",
  constraints: [
    {
      text: "Once a setting passes, every larger setting passes too.",
      kind: "domain",
      source: "stated",
      bound: "none",
    },
    {
      text: "Read at most O(log n) entries.",
      kind: "time",
      source: "stated",
      bound: "log",
    },
  ],
  entry: { name: "first_passing", params: ["passes"] },
  reference:
    "def first_passing(passes):\n    lo, hi = 0, len(passes)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if passes[mid]:\n            hi = mid\n        else:\n            lo = mid + 1\n    return lo if lo < len(passes) else -1\n",
  oracle:
    "def first_passing(passes):\n    for i, ok in enumerate(passes):\n        if ok:\n            return i\n    return -1\n",
  cases: [
    c("([False, False, True, True],)", "2", "the example", "statement"),
    c("([False, False, False],)", "-1", "nothing passes"),
    c("([True, True, True],)", "0", "everything passes"),
    c(
      "([False, True, True, True, True, True, True],)",
      "1",
      "a passing middle is not the first",
    ),
    c("([True],)", "0", "single passing"),
    c("([False],)", "-1", "single failing"),
  ],
  compare: "exact",
  scaling: { args: "([False] * n,)", sizes: [1000, 8000, 64000] },
  concept: {
    name: "A threshold",
    explanation:
      "On a dimmer switch there is a lowest position at which the lamp is visibly on; every higher position is also on.",
  },
  footholds: [
    "For [False, False, True, True] which position should be returned?",
  ],
  steps: [
    {
      action:
        "Halve the range, keeping a passing middle as a candidate and continuing to its left.",
      code: "",
      why: "A passing setting may not be the smallest one.",
      contains_answer: true,
    },
  ],
  decisions: [
    {
      id: "smallest-passing",
      name: "narrowing to the smallest passing setting",
      description: "A passing probe is a candidate, not the answer.",
    },
  ],
};
const capacityVariant = {
  title: "Smallest machine setting that passes",
  prompt:
    "A machine has settings numbered 0, 1, 2 and so on. A list passes records, for each setting in increasing order, whether a part made at that setting passed inspection (True) or failed (False). Once a setting passes, every larger setting passes too. Write first_passing(passes) that returns the number of the smallest setting that passes, or -1 if none does. The inspection is slow, so your function may read at most O(log n) entries of the list.\nExample: first_passing([False, False, True, True]) returns 2.",
  same: "A probe that succeeds is only a candidate; the search has to continue towards the boundary.",
  changed:
    "Booleans instead of numbers, one boundary instead of two, a monotone test instead of equality.",
  shortcut: "Binary search that returns as soon as it reads a passing entry.",
  shortcut_code:
    "def first_passing(passes):\n    lo, hi = 0, len(passes) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if passes[mid]:\n            return mid\n        lo = mid + 1\n    return -1\n",
  new_prerequisites: [] as string[],
};
export const FOLLOW_UPS = {
  good: { variant: capacityVariant, plan: capacityPlan },
  giveaway: {
    variant: {
      ...capacityVariant,
      title: "Continuing past a match to reach the boundary",
    },
    plan: {
      ...capacityPlan,
      title: "Continuing past a match to reach the boundary",
    },
  },
  contradictory: {
    variant: capacityVariant,
    plan: {
      ...capacityPlan,
      cases: capacityPlan.cases.map((x, i) =>
        i === 2 ? { ...x, expected: "1" } : x,
      ),
    },
  },
  cosmetic: {
    variant: {
      ...capacityVariant,
      title: "Positions of a value",
      prompt: boundary.text
        .replace("[1, 3, 3, 3, 9], 3", "[2, 5, 5, 5, 8], 5")
        .replace("(1, 3)", "(1, 3)"),
    },
    plan: { ...boundary.plan, title: "Positions of a value" },
  },
  prerequisite: {
    variant: { ...capacityVariant, new_prerequisites: ["bitwise operators"] },
    plan: capacityPlan,
  },
  weakShortcut: {
    variant: { ...capacityVariant, shortcut_code: capacityPlan.reference },
    plan: capacityPlan,
  },
};
