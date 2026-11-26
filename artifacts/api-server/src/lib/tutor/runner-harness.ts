// Python side of the code runner. It executes inside Pyodide in a separate, permission-restricted
// Node process (see runner.ts); nothing here runs in the API process.
export const HARNESS = String.raw`
import sys, io, ast, json, builtins, traceback

_ALLOWED = {"math", "itertools", "functools", "collections", "heapq", "bisect", "string", "re", "random", "typing",
            "dataclasses", "copy", "operator", "fractions", "decimal", "statistics", "enum", "abc", "array", "queue", "time", "sys"}
_real_import = builtins.__import__

def _guarded_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level or name.split(".")[0] not in _ALLOWED:
        raise ImportError("the module '" + name + "' is not available in this runner")
    return _real_import(name, globals, locals, fromlist, level)

def _no_input(*args):
    raise RuntimeError("input() is not available here; call your function with arguments instead")

def _no_open(*args, **kwargs):
    raise RuntimeError("files are not available in this runner")

_safe = dict(vars(builtins))
_safe.update({"__import__": _guarded_import, "input": _no_input, "open": _no_open, "breakpoint": _no_input, "help": _no_input})

# The JavaScript bridge is removed so learner code cannot reach the host process through it.
sys.meta_path[:] = [f for f in sys.meta_path if "Js" not in type(f).__name__]
for _m in [m for m in sys.modules if m.split(".")[0] in ("js", "pyodide_js")]:
    sys.modules[_m] = None
sys.modules["js"] = None
sys.modules["pyodide_js"] = None

class _StepLimit(BaseException):
    pass

class _Out(io.StringIO):
    def __init__(self, limit):
        super().__init__()
        self.limit = limit
        self.cut = False
    def write(self, s):
        room = self.limit - self.tell()
        if len(s) > room:
            self.cut = True
            s = s[:max(room, 0)]
        return super().write(s)

def _brief(value, limit=120):
    try:
        text = repr(value)
    except BaseException:
        text = "<unprintable>"
    return text if len(text) <= limit else text[:limit - 3] + "..."

def _error(exc):
    line = None
    for frame in traceback.extract_tb(exc.__traceback__):
        if frame.filename == "<attempt>":
            line = frame.lineno
    if isinstance(exc, RecursionError):
        return {"type": "RecursionError", "message": "the calls nested too deeply (maximum recursion depth exceeded)", "line": line}
    return {"type": type(exc).__name__, "message": str(exc)[:300], "line": line}

def _same(a, b, mode):
    if mode == "unordered":
        try:
            if isinstance(a, (list, tuple, set, frozenset)) and isinstance(b, (list, tuple, set, frozenset)):
                return sorted(a, key=repr) == sorted(b, key=repr)
        except BaseException:
            return False
    if mode in ("sequence", "unordered"):
        if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
            return len(a) == len(b) and all(_same(x, y, "sequence") for x, y in zip(a, b))
    if isinstance(a, bool) != isinstance(b, bool):
        return False
    if isinstance(a, float) or isinstance(b, float):
        try:
            return abs(a - b) <= 1e-9 * max(1.0, abs(a), abs(b))
        except BaseException:
            return False
    return type(a) == type(b) and a == b if mode == "exact" else a == b

class _Run:
    def __init__(self, job):
        self.limit = int(job.get("stepLimit", 200000))
        self.steps = 0
        self.trace = None
        self.max_rows = int(job.get("traceRows", 80))

    def tracer(self, frame, event, arg):
        if frame.f_code.co_filename != "<attempt>":
            return None
        if event == "line":
            self.steps += 1
            if self.steps > self.limit:
                raise _StepLimit()
            if self.trace is not None and len(self.trace) < self.max_rows and frame.f_code.co_name != "<module>":
                self.trace.append({"line": frame.f_lineno, "fn": frame.f_code.co_name, "depth": self.depth(frame),
                                   "vars": {k: _brief(v, 60) for k, v in list(frame.f_locals.items())[:8] if not k.startswith("__")}})
        elif event == "return" and self.trace is not None and len(self.trace) < self.max_rows and frame.f_code.co_name != "<module>":
            self.trace.append({"line": frame.f_lineno, "fn": frame.f_code.co_name, "depth": self.depth(frame), "returns": _brief(arg, 60)})
        return self.tracer

    def depth(self, frame):
        d = 0
        f = frame.f_back
        while f is not None:
            if f.f_code.co_filename == "<attempt>" and f.f_code.co_name != "<module>":
                d += 1
            f = f.f_back
        return d

    def guarded(self, fn):
        out = _Out(10000)
        old = sys.stdout
        sys.stdout = out
        start = self.steps
        result = {"status": "ok"}
        sys.settrace(self.tracer)
        try:
            result["value"] = fn()
        except _StepLimit:
            result = {"status": "step_limit"}
        except BaseException as exc:
            result = {"status": "error", "error": _error(exc)}
        finally:
            sys.settrace(None)
            sys.stdout = old
        result["printed"] = out.getvalue()
        result["printedCut"] = out.cut
        result["steps"] = self.steps - start
        return result

def _entry(raw):
    job = json.loads(raw)
    code = job["code"]
    res = {"syntax": None, "functions": [], "setup": None, "calls": [], "scale": None}
    try:
        tree = ast.parse(code, "<attempt>")
        compiled = compile(tree, "<attempt>", "exec")
    except SyntaxError as e:
        res["syntax"] = {"line": e.lineno, "column": e.offset, "message": e.msg, "text": (e.text or "").rstrip()}
        return json.dumps(res)
    res["functions"] = [{"name": n.name, "params": [a.arg for a in n.args.args], "line": n.lineno} for n in tree.body if isinstance(n, ast.FunctionDef)]
    if job.get("syntaxOnly"):
        return json.dumps(res)
    run = _Run(job)
    ns = {"__name__": "__main__", "__builtins__": dict(_safe)}
    setup = run.guarded(lambda: exec(compiled, ns))
    setup.pop("value", None)
    res["setup"] = setup
    if setup["status"] != "ok":
        return json.dumps(res)

    def target(name):
        if name in ns and callable(ns[name]):
            return ns[name], name
        if len(res["functions"]) == 1:
            only = res["functions"][0]["name"]
            return ns[only], only
        return None, None

    for call in job.get("calls", []):
        item = {"id": call.get("id")}
        try:
            if "expr" in call:
                thunk_code = compile(call["expr"], "<call>", "eval")
                thunk = lambda: eval(thunk_code, ns)
            else:
                fn, used = target(call["fn"])
                if fn is None:
                    item.update({"status": "no_entry", "printed": "", "steps": 0})
                    res["calls"].append(item)
                    continue
                item["entry"] = used
                args = eval(call["args"], {"__builtins__": dict(_safe)})
                if not isinstance(args, tuple):
                    args = (args,)
                thunk = lambda: fn(*args)
        except BaseException as exc:
            item.update({"status": "bad_input", "error": {"type": type(exc).__name__, "message": str(exc)[:300], "line": None}, "printed": "", "steps": 0})
            res["calls"].append(item)
            continue
        if call.get("trace"):
            run.trace = []
        outcome = run.guarded(thunk)
        if call.get("trace"):
            item["trace"] = run.trace
            item["traceCut"] = len(run.trace) >= run.max_rows
            run.trace = None
        if outcome["status"] == "ok":
            value = outcome.pop("value")
            item["returned"] = _brief(value, 600)
            item["returnedNone"] = value is None
            if "expected" in call:
                try:
                    want = eval(call["expected"], {"__builtins__": dict(_safe)})
                    item["match"] = bool(_same(value, want, call.get("compare", "sequence")))
                except BaseException as exc:
                    item["match"] = None
                    item["expectedError"] = str(exc)[:200]
        item.update(outcome)
        res["calls"].append(item)
        if outcome["status"] == "step_limit" and call.get("stopOnLimit", True):
            break

    scale = job.get("scale")
    if scale:
        rows = []
        fn, used = target(scale["fn"])
        for n in scale["sizes"]:
            if fn is None:
                break
            try:
                args = eval(scale["args"], {"__builtins__": dict(_safe), "n": n})
                if not isinstance(args, tuple):
                    args = (args,)
            except BaseException as exc:
                rows.append({"n": n, "status": "bad_input"})
                break
            outcome = run.guarded(lambda: fn(*args))
            rows.append({"n": n, "status": outcome["status"], "steps": outcome["steps"]})
            if outcome["status"] != "ok":
                break
        res["scale"] = rows
    return json.dumps(res)
`;
