// Python side of the code runner. It executes inside Pyodide in a separate, permission-restricted
// Node process (see runner.ts); nothing here runs in the API process.
export const HARNESS = String.raw`
import sys, io, ast, json, builtins, traceback, math

# Pure stdlib allowlist only; blocks network, OS, subprocess, and dynamic file access.
_ALLOWED = {"math", "itertools", "functools", "collections", "heapq", "bisect", "string", "re", "random", "typing",
            "dataclasses", "copy", "operator", "fractions", "decimal", "statistics", "enum", "abc", "array", "queue", "time", "sys"}
_real_import = builtins.__import__

def _guarded_import(name, globals=None, locals=None, fromlist=(), level=0):
    if level or name.split(".")[0] not in _ALLOWED:
        raise ImportError("the module '" + name + "' is not available in this runner")
    return _real_import(name, globals, locals, fromlist, level)

# Block interactive/filesystem builtins that would hang or attempt I/O inside headless Wasm.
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

# Raised via sys.settrace when a learner draft exceeds the per-run step budget (infinite-loop guard).
class _StepLimit(BaseException):
    pass

# Bounds captured stdout per run so runaway print loops cannot exhaust host Node memory.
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

# Compares return values according to plan semantics: exact type+value, ordered sequence, or unordered bag,
# while avoiding bool==int equality and tolerating float round-off within 1e-9 relative tolerance.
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

_operators = {
    ast.Add: "__add__", ast.Sub: "__sub__", ast.Mult: "__mul__",
    ast.Div: "__truediv__", ast.FloorDiv: "__floordiv__", ast.Mod: "__mod__",
    ast.USub: "__neg__", ast.UAdd: "__pos__", ast.Eq: "__eq__", ast.Lt: "__lt__",
    ast.Subscript: "__getitem__",
}
_scenario_builtins = {"str": str, "list": list, "tuple": tuple, "len": len}
_scenario_nodes = (ast.Expression, ast.Name, ast.Load, ast.Constant, ast.List, ast.Tuple,
                   ast.Dict, ast.Attribute, ast.Call, ast.BinOp, ast.UnaryOp, ast.Compare,
                   ast.Subscript, ast.Slice, ast.Not, *tuple(_operators))

def _scenario_expression(node):
    names = set()
    for item in ast.walk(node):
        if not isinstance(item, _scenario_nodes):
            raise ValueError("Unsupported test operation")
        if isinstance(item, (ast.Name, ast.Attribute)):
            name = item.id if isinstance(item, ast.Name) else item.attr
            if name.startswith("_"):
                raise ValueError("Tests must use the public interface")
            if isinstance(item, ast.Name):
                names.add(name)
        if isinstance(item, ast.Call) and not isinstance(item.func, (ast.Name, ast.Attribute)):
            raise ValueError("A test call needs a named function or method")
    return compile(ast.Expression(node), "<test case>", "eval"), names, node

def _uses_exercise(node, derived):
    return any(isinstance(part, ast.Name) and part.id in derived for part in ast.walk(node))

def _observed_operations(node, derived):
    for item in ast.walk(node):
        if isinstance(item, ast.Call) and isinstance(item.func, ast.Name):
            name = item.func.id
            if name in derived:
                yield name
            elif name in ("str", "len") and any(_uses_exercise(arg, derived) for arg in item.args):
                yield "__str__" if name == "str" else "__len__"
        elif isinstance(item, ast.Attribute) and _uses_exercise(item.value, derived):
            yield item.attr
        elif isinstance(item, (ast.BinOp, ast.UnaryOp)) and _uses_exercise(item, derived):
            if type(item.op) in _operators:
                yield _operators[type(item.op)]
        elif isinstance(item, ast.Subscript) and _uses_exercise(item.value, derived):
            yield "__getitem__"
        elif isinstance(item, ast.Compare) and _uses_exercise(item, derived):
            yield from (_operators[type(op)] for op in item.ops)

def _finite_number(text):
    value = float(text)
    if not math.isfinite(value):
        raise ValueError("Use a finite expected number")
    return value

def _compile_scenario(scenario):
    setup = []
    for line in scenario["setup"]:
        statements = ast.parse(line).body
        if len(statements) != 1:
            raise ValueError("Use one action per setup line")
        stmt = statements[0]
        if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1 and isinstance(stmt.targets[0], ast.Name):
            name = stmt.targets[0].id
            if name.startswith("_") or name in _scenario_builtins:
                raise ValueError("Invalid setup variable")
        elif isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
            name = None
        else:
            raise ValueError("Setup requires a named assignment or a call")
        code, names, node = _scenario_expression(stmt.value)
        setup.append((name, code, names, node))
    observation = ast.parse(scenario["observe"], mode="eval").body
    if not any(isinstance(item, ast.Name) and item.id not in _scenario_builtins for item in ast.walk(observation)):
        raise ValueError("The observation must refer to the exercise under test")
    observe = _scenario_expression(observation)
    expect = scenario["expectation"]
    kind, want = expect["kind"], expect["value"]
    if kind in ("json", "approximate"):
        want = json.loads(want, parse_float=_finite_number, parse_constant=_finite_number)
    if kind == "approximate" and type(want) not in (int, float):
        raise ValueError("Approximate comparison needs a JSON number")
    if kind != "exception" and "exception_type" in expect:
        raise ValueError("Only an exception may specify an exception type")
    return setup, observe, kind, want, expect.get("exception_type")

def _scenario_equal(actual, expected):
    if isinstance(expected, bool):
        return type(actual) is bool and actual == expected
    if expected is None:
        return actual is None
    if type(expected) in (int, float):
        return type(actual) in (int, float) and actual == expected
    if isinstance(expected, list):
        return isinstance(actual, list) and len(actual) == len(expected) and all(
            _scenario_equal(a, b) for a, b in zip(actual, expected))
    if isinstance(expected, dict):
        return isinstance(actual, dict) and actual.keys() == expected.keys() and all(
            _scenario_equal(actual[k], expected[k]) for k in expected)
    return isinstance(actual, str) and actual == expected

class _InvalidScenario(Exception):
    pass

def _run_scenario(compiled, ns, alias, entry):
    setup, observe, kind, want, error_type = compiled
    scope = {k: v for k, v in ns.items() if not k.startswith("_")}
    scope.update(_scenario_builtins)
    scope["__builtins__"] = {}
    if alias and entry in ns:
        scope[alias] = ns[entry]
    derived = {k for k, v in scope.items() if k not in _scenario_builtins and callable(v)}
    operations = set()
    for name, _, names, node in setup:
        operations.update(_observed_operations(node, derived))
        if name is not None:
            if names & derived:
                derived.add(name)
            else:
                derived.discard(name)
    observe_code, observe_names, observe_node = observe
    if not observe_names & derived:
        raise _InvalidScenario("The observation is independent of the exercise under test")
    operations.update(_observed_operations(observe_node, derived))
    for name, code, _, _ in setup:
        value = eval(code, scope)
        if name is not None:
            scope[name] = value
    try:
        value = eval(observe_code, scope)
    except Exception as exc:
        if kind != "exception":
            raise
        actual_type, message = type(exc).__name__, str(exc)
        matched = message == want and (error_type is None or actual_type == error_type)
        return (actual_type, message), matched, sorted(operations)
    if kind == "exception":
        return value, False, sorted(operations)
    if kind == "approximate":
        matched = type(value) in (int, float) and math.isclose(value, want, rel_tol=1e-9, abs_tol=1e-12)
    else:
        matched = _scenario_equal(value, want)
    return value, matched, sorted(operations)

def _passive_fixture(node, attributes):
    if node.bases or node.keywords or node.decorator_list or getattr(node, "type_params", ()):
        return False
    methods = node.body[1:] if ast.get_docstring(node) is not None else node.body
    if len(methods) != 1 or not isinstance(methods[0], ast.FunctionDef):
        return False
    method = methods[0]
    params = method.args
    if (method.name != "__init__" or method.decorator_list or method.returns or
            getattr(method, "type_params", ()) or params.posonlyargs or params.kwonlyargs or
            params.vararg or params.kwarg or params.defaults or any(arg.annotation for arg in params.args)):
        return False
    if not params.args or params.args[0].arg != "self":
        return False
    fields = [arg.arg for arg in params.args[1:]]
    statements = method.body[1:] if ast.get_docstring(method) is not None else method.body
    if not fields or len(statements) != len(fields) or not all(field in attributes and not field.startswith("_") for field in fields):
        return False
    assigned = set()
    for stmt in statements:
        if not isinstance(stmt, ast.Assign) or len(stmt.targets) != 1 or not isinstance(stmt.value, ast.Name):
            return False
        target = stmt.targets[0]
        if not (isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and
                target.value.id == "self" and target.attr == stmt.value.id):
            return False
        assigned.add(target.attr)
    return assigned == set(fields)

def _load_input_fixtures(spec, tree, ns):
    if not spec:
        return
    # Only share passive input types described by the assignment. Never borrow the implementation under test.
    defined = {node.name for node in tree.body if isinstance(node, (ast.ClassDef, ast.FunctionDef))}
    try:
        reference = ast.parse(spec["reference"])
    except SyntaxError:
        return
    for node in reference.body:
        if (isinstance(node, ast.ClassDef) and node.name in spec["names"] and node.name not in defined
                and _passive_fixture(node, spec["attributes"])):
            exec(compile(ast.Module(body=[node], type_ignores=[]), "<input fixture>", "exec"), ns)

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
    def load_attempt():
        _load_input_fixtures(job.get("sharedInputFixtures"), tree, ns)
        exec(compiled, ns)
    setup = run.guarded(load_attempt)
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

    def call_named(call, fn):
        class_case = call.get("classCase")
        args = eval(call["args"], ns if class_case is not None else {"__builtins__": dict(_safe)})
        if not isinstance(args, tuple):
            args = (args,)
        value = fn(*args)
        if class_case is not None and class_case.get("member"):
            value = getattr(value, class_case["member"])
            if "memberArgs" in class_case:
                return value(*eval(class_case["memberArgs"], ns))
        if "observeArgument" in call:
            return args[call["observeArgument"]]
        return value

    def observe_exception(thunk):
        try:
            thunk()
        except Exception as exc:
            return (type(exc).__name__, str(exc))
        return None

    for call in job.get("calls", []):
        item = {"id": call.get("id")}
        scenario = None
        try:
            if "scenario" in call:
                try:
                    scenario = _compile_scenario(call["scenario"])
                except (SyntaxError, ValueError, TypeError, RecursionError) as exc:
                    item.update({"status": "bad_input", "expectedError": str(exc)[:200], "printed": "", "steps": 0})
                    res["calls"].append(item)
                    continue
                thunk = lambda: _run_scenario(scenario, ns, call.get("scenarioEntry"), call.get("fn"))
            elif "expr" in call:
                thunk_code = compile(call["expr"], "<call>", "eval")
                thunk = lambda: eval(thunk_code, ns)
            else:
                fn, used = target(call["fn"])
                if ("classCase" in call and (used != call["fn"] or not isinstance(fn, type))) or ("observeArgument" in call and used != call["fn"]):
                    fn = None
                if fn is None:
                    item.update({"status": "no_entry", "printed": "", "steps": 0})
                    res["calls"].append(item)
                    continue
                item["entry"] = used
                if "classCase" in call or "observeArgument" in call or call.get("observeError"):
                    thunk = lambda: call_named(call, fn)
                else:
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
        outcome = run.guarded(lambda: observe_exception(thunk) if call.get("observeError") else thunk())
        if call.get("trace"):
            item["trace"] = run.trace
            item["traceCut"] = len(run.trace) >= run.max_rows
            run.trace = None
        if outcome["status"] == "ok":
            value = outcome.pop("value")
            if scenario is not None:
                value, item["match"], item["operations"] = value
            item["returned"] = value[:600] if scenario is not None and scenario[2] == "text" and isinstance(value, str) else _brief(value, 600)
            item["returnedNone"] = value is None
            if scenario is None and "expected" in call:
                try:
                    try:
                        want = ast.literal_eval(call["expected"])
                    except (SyntaxError, ValueError):
                        if call.get("classCase", {}).get("member") != "__str__" or call.get("observeError"):
                            raise
                        # Legacy plans stored actual text without Python quotes for __str__.
                        want = call["expected"]
                    if call.get("observeError") and not (isinstance(want, tuple) and len(want) == 2 and all(isinstance(part, str) for part in want)):
                        raise ValueError("An expected exception needs a type name and message")
                    if call.get("observeError") and call.get("errorTypeOnly"):
                        item["match"] = isinstance(value, tuple) and value[0] == want[0]
                    else:
                        item["match"] = bool(_same(value, want, call.get("compare", "sequence")))
                except BaseException as exc:
                    item["match"] = None
                    item["expectedError"] = str(exc)[:200]
        elif scenario is not None and outcome.get("error", {}).get("type") == "_InvalidScenario":
            item["expectedError"] = outcome["error"]["message"]
            outcome["status"] = "bad_input"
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
