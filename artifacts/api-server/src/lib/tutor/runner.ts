import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { HARNESS } from "./runner-harness";
import type { CheckScenario } from "./check-scenario";

// Learner and model-written Python never runs in the API process. Each job gets a fresh Node child
// that hosts Pyodide (CPython on WebAssembly) with an empty environment, the Node permission system
// (no file writes, no child processes, no workers, reads limited to the Pyodide package), a memory
// cap, a step limit inside Python and a wall-clock kill here. A child is never reused after a job.

export type Call = {
  id?: string;
  expr?: string;
  fn?: string;
  args?: string;
  expected?: string;
  compare?: "exact" | "sequence" | "unordered";
  trace?: boolean;
  observeArgument?: number;
  classCase?: { member?: string; memberArgs?: string };
  observeError?: boolean;
  errorTypeOnly?: boolean;
  scenario?: CheckScenario;
  scenarioEntry?: string;
};
export type RunJob = {
  code: string;
  calls?: Call[];
  syntaxOnly?: boolean;
  stepLimit?: number;
  traceRows?: number;
  scale?: { fn: string; args: string; sizes: number[] };
  sharedInputFixtures?: { reference: string; names: string[]; attributes: string[] };
};
export type RunError = { type: string; message: string; line: number | null };
export type TraceRow = {
  line: number;
  fn: string;
  depth: number;
  vars?: Record<string, string>;
  returns?: string;
};
export type CallResult = {
  id?: string;
  status: "ok" | "error" | "step_limit" | "no_entry" | "bad_input";
  entry?: string;
  returned?: string;
  returnedNone?: boolean;
  match?: boolean | null;
  expectedError?: string;
  operations?: string[];
  printed: string;
  printedCut?: boolean;
  steps: number;
  error?: RunError;
  trace?: TraceRow[];
  traceCut?: boolean;
};
export type RunResult = {
  status: "completed" | "timeout" | "unavailable";
  syntax: {
    line: number | null;
    column: number | null;
    message: string;
    text: string;
  } | null;
  functions: { name: string; params: string[]; line: number }[];
  setup: {
    status: "ok" | "error" | "step_limit";
    printed: string;
    steps: number;
    error?: RunError;
  } | null;
  calls: CallResult[];
  scale: { n: number; status: string; steps?: number }[] | null;
  ms: number;
};

const CHILD = `
import { pathToFileURL } from "node:url";
import { createInterface } from "node:readline";
import { constants } from "node:fs";
const dir = process.argv[2];
// Pyodide only needs the file-system constants from process.binding, which the permission system denies.
process.binding = name => { if (name === "constants") return { fs: constants }; throw new Error("unavailable"); };
const { loadPyodide } = await import(pathToFileURL(dir + "/pyodide.mjs").href);
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const py = await loadPyodide({ indexURL: dir + "/", stdout: () => {}, stderr: () => {} });
for (const name of ["fetch", "WebSocket", "XMLHttpRequest", "EventSource"]) delete globalThis[name];
py.runPython(JSON.parse((await lines.next()).value));
const entry = py.globals.get("_entry");
process.stdout.write("READY\\n");
const job = (await lines.next()).value;
process.stdout.write("RESULT " + entry(job) + "\\n", () => process.exit(0));
`;

const WALL_MS = Number(process.env.EXPLAINIT_RUNNER_TIMEOUT_MS ?? 15000);
const START_MS = 90000;
const MAX_ACTIVE = 2;
let pyodideDir: string | null | undefined;
function locate() {
  // A host that cannot isolate untrusted code (no egress restriction around this process) turns
  // execution off; every caller already handles an unavailable runner.
  if (process.env.EXPLAINIT_CODE_RUNNER === "off") return null;
  if (pyodideDir !== undefined) return pyodideDir;
  try {
    pyodideDir = path.dirname(
      realpathSync(require.resolve("pyodide/package.json")),
    );
  } catch {
    pyodideDir = null;
  }
  return pyodideDir;
}

let scriptPath: string | undefined;
function script() {
  if (!scriptPath) {
    scriptPath = path.join(realpathSync(tmpdir()), `explainit-runner-${createHash("sha256").update(CHILD).digest("hex").slice(0, 12)}.mjs`);
    writeFileSync(scriptPath, CHILD);
  }
  return scriptPath;
}

type Warm = {
  child: ChildProcess;
  ready: Promise<boolean>;
  buffer: { text: string };
};
let warm: Warm | null = null;
let active = 0;
const waiting: (() => void)[] = [];

function start(): Warm | null {
  const dir = locate();
  if (!dir) return null;
  const child = spawn(
    process.execPath,
    ["--permission", `--allow-fs-read=${dir}/*`, `--allow-fs-read=${script()}`, "--max-old-space-size=512", "--stack-size=3000", script(), dir],
    { env: {}, stdio: ["pipe", "pipe", "pipe"] },
  );
  const buffer = { text: "" };
  let errText = "";
  let settled = false;
  child.stderr!.on("data", (chunk: Buffer) => {
    if (errText.length < 4000) errText += chunk.toString("utf8").slice(0, 4000 - errText.length);
  });
  const ready = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        console.warn("[runner] pyodide worker timed out before READY", { stderr: errText.slice(0, 600) });
        resolve(false);
      }
    }, START_MS);
    child.stdout!.on("data", (chunk: Buffer) => {
      buffer.text += chunk.toString("utf8");
      if (buffer.text.length > 4_000_000) child.kill("SIGKILL");
      if (!settled && buffer.text.startsWith("READY\n")) {
        settled = true;
        clearTimeout(timer);
        resolve(true);
      }
    });
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        console.warn("[runner] pyodide worker exited before READY", { code, signal, stderr: errText.slice(0, 600) });
        resolve(false);
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        console.warn("[runner] pyodide worker spawn error", { error: err.message });
        resolve(false);
      }
    });
  });
  child.stdin!.on("error", () => {});
  child.stdin!.write(JSON.stringify(HARNESS) + "\n");
  // A waiting child must not keep a finished test or a shutting-down server alive.
  child.unref();
  (child.stdout as unknown as { unref?: () => void }).unref?.();
  (child.stderr as unknown as { unref?: () => void }).unref?.();
  (child.stdin as unknown as { unref?: () => void }).unref?.();
  return { child, ready, buffer };
}

export function runnerAvailable() {
  return locate() !== null;
}
export function prewarmRunner() {
  if (!warm) warm = start();
}

const EMPTY = {
  syntax: null,
  functions: [],
  setup: null,
  calls: [],
  scale: null,
};

export async function runPython(job: RunJob): Promise<RunResult> {
  const began = Date.now();
  if (active >= MAX_ACTIVE)
    await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    const current = warm ?? start();
    warm = null;
    if (!current) return { ...EMPTY, status: "unavailable", ms: 0 };
    current.child.ref();
    (current.child.stdout as unknown as { ref?: () => void }).ref?.();
    if (!(await current.ready)) {
      current.child.kill("SIGKILL");
      return { ...EMPTY, status: "unavailable", ms: Date.now() - began };
    }
    warm = start();
    const sent = Date.now();
    const text = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        current.child.kill("SIGKILL");
        resolve(null);
      }, WALL_MS);
      const done = () => {
        clearTimeout(timer);
        const line = current.buffer.text
          .split("\n")
          .find((l) => l.startsWith("RESULT "));
        resolve(line ? line.slice(7) : null);
      };
      current.child.on("exit", done);
      if (current.child.exitCode !== null) done();
      else current.child.stdin!.write(JSON.stringify(job) + "\n");
    });
    if (text === null)
      return {
        ...EMPTY,
        status: Date.now() - sent >= WALL_MS - 50 ? "timeout" : "unavailable",
        ms: Date.now() - began,
      };
    return { ...JSON.parse(text), status: "completed", ms: Date.now() - began };
  } finally {
    active--;
    waiting.shift()?.();
  }
}
