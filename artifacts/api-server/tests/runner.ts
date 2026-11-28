import assert from "node:assert/strict";
import { runPython, runnerAvailable } from "../src/lib/tutor/runner";

// Real executions in the isolated Pyodide runner. Nothing here is scripted.
async function main() {
  // The host switch turns execution off before any child process exists.
  process.env.EXPLAINIT_CODE_RUNNER = "off";
  assert.equal(runnerAvailable(), false);
  assert.equal((await runPython({ code: "x = 1\n" })).status, "unavailable");
  delete process.env.EXPLAINIT_CODE_RUNNER;
  assert.equal(runnerAvailable(), true);
  const prints = await runPython({
    code: "def count(xs):\n    c = 0\n    for x in xs:\n        if x % 2 == 0:\n            c += 1\n    print(c)\n",
    calls: [{ fn: "count", args: "([2, 4, 5, 8],)", expected: "3" }],
  });
  assert.equal(prints.status, "completed");
  assert.equal(prints.calls[0]!.returnedNone, true);
  assert.equal(prints.calls[0]!.printed, "3\n");
  assert.equal(prints.calls[0]!.match, false, "printing 3 is not returning 3");

  const returns = await runPython({
    code: "def count(xs):\n    return sum(1 for x in xs if x % 2 == 0)\n",
    calls: [
      { fn: "count", args: "([2, 4, 5, 8],)", expected: "3", trace: true },
      { expr: "count([])" },
    ],
  });
  assert.equal(returns.calls[0]!.match, true);
  assert.equal(returns.calls[0]!.returned, "3");
  assert.ok(returns.calls[0]!.trace!.length > 0);
  assert.equal(returns.calls[1]!.returned, "0");

  const syntax = await runPython({
    code: "def f(x)\n    return x\n",
    calls: [{ expr: "f(1)" }],
  });
  assert.equal(syntax.syntax?.line, 1);
  assert.equal(syntax.calls.length, 0);

  const early = await runPython({
    code: "def biggest(xs):\n    best = xs[0]\n    for x in xs:\n        if x > best:\n            best = x\n        return best\n",
    calls: [{ fn: "biggest", args: "([1, 9, 3],)", expected: "9" }],
  });
  assert.equal(early.calls[0]!.match, false);
  assert.equal(early.calls[0]!.returned, "1");

  const crash = await runPython({
    code: "def first(xs):\n    return xs[0]\n",
    calls: [{ fn: "first", args: "([],)" }],
  });
  assert.equal(crash.calls[0]!.status, "error");
  assert.equal(crash.calls[0]!.error?.type, "IndexError");
  assert.equal(crash.calls[0]!.error?.line, 2);

  const loop = await runPython({
    code: "def spin(n):\n    while True:\n        n += 1\n",
    calls: [{ fn: "spin", args: "(1,)" }],
  });
  assert.equal(loop.status, "completed");
  assert.equal(
    loop.calls[0]!.status,
    "step_limit",
    "a runaway loop stops at the step limit",
  );

  const stubborn = await runPython({
    code: "def spin():\n    while True:\n        try:\n            while True:\n                pass\n        except BaseException:\n            pass\n",
    calls: [{ fn: "spin", args: "()" }],
  });
  assert.equal(
    stubborn.status,
    "timeout",
    "code that swallows the step limit is killed by the wall clock",
  );
  const after = await runPython({
    code: "x = 2 + 2\n",
    calls: [{ expr: "x" }],
  });
  assert.equal(
    after.calls[0]!.returned,
    "4",
    "the next run works after a killed one",
  );

  const noisy = await runPython({
    code: "def shout():\n    for i in range(100000):\n        print('line', i)\n",
    calls: [{ fn: "shout", args: "()" }],
    stepLimit: 2_000_000,
  });
  assert.equal(noisy.calls[0]!.printedCut, true);
  assert.ok(noisy.calls[0]!.printed.length <= 10000);

  const escape = await runPython({
    code: "",
    calls: [
      { expr: "__import__('os').environ" },
      { expr: "__import__('js')" },
      { expr: "open('/etc/passwd').read()" },
      { expr: "__import__('subprocess').run(['ls'])" },
      { expr: "__import__('socket')" },
    ],
  });
  assert.deepEqual(
    escape.calls.map((c) => c.status),
    ["error", "error", "error", "error", "error"],
    "os, js, files, subprocess and sockets are refused",
  );

  const deep = await runPython({
    code: "import sys\nsys.setrecursionlimit(5000)\nmemo = {}\ndef ways(n):\n    if n <= 1:\n        return 1\n    if n not in memo:\n        memo[n] = ways(n - 1) + ways(n - 2)\n    return memo[n]\n",
    calls: [{ fn: "ways", args: "(500,)" }],
  });
  assert.equal(
    deep.calls[0]!.status,
    "ok",
    `recursion to depth 500 works: ${JSON.stringify(deep.calls[0]!.error)}`,
  );

  const scale = await runPython({
    code: "def find(xs, t):\n    for i, x in enumerate(xs):\n        if x == t:\n            return i\n    return -1\n",
    stepLimit: 3_000_000,
    scale: {
      fn: "find",
      args: "(list(range(n)), -1)",
      sizes: [200, 2000, 20000],
    },
  });
  const steps = scale.scale!.map((r) => r.steps!);
  assert.ok(
    steps[2]! / steps[1]! > 8 && steps[1]! / steps[0]! > 8,
    `a linear scan grows with n: ${steps}`,
  );

  const unordered = await runPython({
    code: "def reach():\n    return {'b', 'a'}\n",
    calls: [
      { fn: "reach", args: "()", expected: "['a', 'b']", compare: "unordered" },
      { fn: "reach", args: "()", expected: "['a', 'b']", compare: "exact" },
    ],
  });
  assert.deepEqual(
    unordered.calls.map((c) => c.match),
    [true, false],
  );
  console.log(
    `runner checks passed (first run ${prints.ms} ms, warm run ${returns.ms} ms)`,
  );
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
