import { evalArithmetic, formatNumber } from "./arith";

export type Help = "check" | "concept" | "hint" | "step" | "all_steps";
export type Request = (
  | { kind: "syntax_check"; code: string | null }
  | { kind: "arithmetic_check"; left: string; right: string }
  | { kind: "reveal"; amount: "next" | "all" }
  | { kind: "concept" } | { kind: "hint" } | { kind: "stuck" }
  | { kind: "attempt"; claimsGeneral: boolean; bare: boolean }
) & { scoped: boolean };

const SCOPED = /\b(just|only)\s+(tell|check|answer|say|confirm)\b|\b(tell|check|confirm|answer)\b[^.?!]{0,25}\b(just|only) (that|this)\b|\bdon'?t (tell|say|show|give|spoil|hint|reveal)\b|\bnothing else\b|\bno (hints?|spoilers?)\b/i;
const ARITH = /([\d(][\d\s+\-*/%().]*?)\s*(?:={1,2}|\bequals?\b|\bequal to\b|\bis the same as\b)\s*(-?[\d(][\d\s+\-*/%().]*\d\)?|-?\d+)/i;

export function classify(message: string, draft: string, help: Help | null): Request {
  const m = message.toLowerCase();
  const scoped = SCOPED.test(message);
  if (help === "step") return { kind: "reveal", amount: "next", scoped };
  if (help === "all_steps") return { kind: "reveal", amount: "all", scoped };
  if (help === "concept") return { kind: "concept", scoped };
  if (help === "hint") return { kind: "hint", scoped };
  const attempt: Request = { kind: "attempt", scoped,
    claimsGeneral: /\b(every|any|all|always|in general|no matter)\b/.test(m) && /\b(work\w*|correct|right|solve\w*|handle\w*)\b/.test(m),
    bare: /^\s*(i (got|get|have)|it'?s|it is|the answer is|answer:?|=)?\s*-?\d+(\.\d+)?\s*\.?\s*$/i.test(message) };
  if (help === "check" || !message.trim()) return !message.trim() && !draft.trim() ? { kind: "stuck", scoped } : attempt;

  const legal = /\b(legal|valid|allowed|permitted|acceptable|ok|okay|fine|correct)\b/.test(m);
  if ((legal && /\b(python|syntax|statement|assign\w*)\b/.test(m)) || (/\bcan i (write|do|use|put|say|type)\b/.test(m) && /\bpython\b/.test(m)) || /\bsyntax error\b/.test(m)) {
    const quoted = /`([^`]+)`/.exec(message)?.[1] ?? null;
    return { kind: "syntax_check", code: quoted ?? (draft.trim() || null), scoped };
  }
  const arith = ARITH.exec(message);
  if (arith && /[+\-*/%]/.test(arith[1]! + arith[2]!) && /\?|\b(is|does|check|right|correct)\b/.test(m) && !/\[/.test(message)) {
    return { kind: "arithmetic_check", left: arith[1]!.trim(), right: arith[2]!.trim(), scoped };
  }
  if (/\b(all|every|the rest of the|remaining) (the |of the )?steps\b|\b(full|whole|complete|entire) (solution|answer|code)\b|\b(tell|give|show) me the (answer|solution|code)\b/.test(m)) return { kind: "reveal", amount: "all", scoped };
  if (/\b(show|give|reveal|see|need|want)\b[^.?!]{0,30}\bstep\b|\b(next|another|one more|first) step\b/.test(m)) return { kind: "reveal", amount: "next", scoped };
  if (/\b(hint|clue|nudge)\b/.test(m)) return { kind: "hint", scoped };
  const ownWork = /\[\s*-?\d/.test(message) || /\bmy (code|function|method|answer|rule|loop|program)\b/.test(m);
  if (!ownWork && (/\bwhat (is|are|does|do|'s)\b[^?]*\b(mean|for|supposed|remember|represent|purpose)\b|\bwhy (do|does|is|are|would|should)\b|\bi (don'?t|do not) (understand|get) (what|why|the|this|that)\b|\b(explain|teach)\b|\bhow does\b[^?]*\bwork\b|\bwhat'?s the (point|idea|concept)\b/.test(m))) return { kind: "concept", scoped };
  if (/\b(stuck|no idea|(don'?t|do not) know|not sure (how|where|what)|where (do i|to|should i) (start|begin)|\blost\b|confused|can'?t (start|figure)|help me|give up)\b/.test(m)) return { kind: "stuck", scoped };
  return attempt;
}

const KEYWORDS = new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
const SIMPLE_VALUE = /^(?:-?\d+(?:\.\d+)?|"[^"\n]*"|'[^'\n]*'|None|True|False|\[\s*\]|float\(\s*['"][+-]?inf['"]\s*\)|[A-Za-z_]\w*(?:\[\s*-?\d+\s*\])?)$/;

// A vetted fact about one simple statement. Anything else is "unknown": the tutor never runs code.
export function checkAssignment(code: string): "valid" | "reserved" | "unknown" {
  const line = code.trim();
  const m = /^([A-Za-z_]\w*)\s*=\s*([^=].*)$/.exec(line);
  if (!m || line.includes("\n")) return "unknown";
  if (KEYWORDS.has(m[1]!)) return "reserved";
  const value = m[2]!.replace(/\s+#.*$/, "").trim();
  return SIMPLE_VALUE.test(value) && (!KEYWORDS.has(value) || ["None", "True", "False"].includes(value)) ? "valid" : "unknown";
}

export function checkArithmetic(left: string, right: string) {
  const a = evalArithmetic(left), b = evalArithmetic(right);
  if (a === null || b === null) return null;
  return { equal: Math.abs(a - b) < 1e-9, left: formatNumber(a), right: formatNumber(b) };
}

export function checkPrediction(message: string, cases: { got: string; gotAliases: string[]; expected: string }): "correct" | "incorrect" | "none" {
  const text = message.toLowerCase().replace(/\[[^\]]*\]/g, " ").replace(/\bzero\b/g, "0");
  const tokens: string[] = text.match(/-?\d+(?:\.\d+)?|[a-z]+/g) ?? [];
  if (tokens.includes(cases.got.toLowerCase()) || cases.gotAliases.some(alias => text.includes(alias))) return "correct";
  return tokens.includes(cases.expected.toLowerCase()) ? "incorrect" : "none";
}
