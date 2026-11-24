import { evalArithmetic, formatNumber } from "./arith";

export type Help = "check" | "concept" | "hint" | "step" | "all_steps";
export type Request = (
  | { kind: "syntax_check"; code: string | null }
  | { kind: "arithmetic_check"; left: string; right: string }
  | { kind: "reveal"; amount: "next" | "all" }
  | { kind: "concept" } | { kind: "hint" } | { kind: "stuck" } | { kind: "hold" } | { kind: "list_input" }
  | { kind: "attempt"; claimsGeneral: boolean; bare: boolean }
) & { scoped: boolean };

const SCOPED = /\b(just|only)\s+(tell|check|answer|say|confirm)\b|\b(tell|check|confirm|answer)\b[^.?!]{0,25}\b(just|only) (that|this)\b|\bdon'?t (tell|say|show|give|spoil|hint|reveal)\b|\bnothing else\b|\bno (hints?|spoilers?)\b/i;
const DECLINED_HELP = /\b(?:no(?! clue\b)|not|without|(?:don't|do not|never) (?:want|give|show|tell|reveal))\s+(?:(?:giving|showing|telling|revealing|seeing|to|see|me|the|a|any|more|another|next|full|whole|worked|final|all) )*(?:hints?|nudges?|clues?|steps?|answers?|solutions?|spoilers?|code)\b/g;
const ARITH = /([\d(][\d\s+\-*/%().]*?)\s*(?:={1,2}|\bequals?\b|\bequal to\b|\bis the same as\b)\s*(-?[\d(][\d\s+\-*/%().]*\d\)?|-?\d+)/i;

// Free text can mention a solution while declining it, quoting it or asking for a hint.
// Only a direct request can open the worked material. Buttons carry explicit intent separately.
function requestedReveal(text: string): "next" | "all" | null {
  const phrase = text.replace(/[.!?]+$/, "").replace(/,?\s+please$/, "")
    .replace(/^(?:yes|ok(?:ay)?|actually|now)[,\s]+/, "").replace(/^(?:please|just)[,\s]+/, "");
  const object = phrase
    .replace(/^(?:(?:can|could|would|will) you (?:please )?|(?:can|could|may) i |i(?:'d like| want| need) to )?(?:show(?: me)?|give me|tell me|reveal|see|have|get|walk me through)\s+/, "")
    .replace(/^i(?:'d like| would like| want| need)\s+/, "");

  const allSteps = /^(?:(?:all|the rest of) (?:of )?(?:the )?steps|every step|(?:the )?remaining steps)$/;
  const wholeSolution = /^(?:the |a )?(?:full|whole|complete|entire|worked|final) (?:solution|answer|code)$/;
  if (allSteps.test(object) || wholeSolution.test(object)) return "all";
  if (object !== phrase && /^(?:the |a )?(?:solution|answer|code)$/.test(object)) return "all";

  const singleStep = /^(?:just |only )?(?:(?:a|one|the|another|one more) )?(?:(?:next|first|worked|single) )?step$/;
  const oneOnly = object.replace(/,? (?:not (?:the )?(?:full |whole )?(?:solution|answer)|only)$/, "");
  if (singleStep.test(oneOnly) && (oneOnly !== "step" || object !== phrase)) return "next";
  return null;
}

export function classify(message: string, draft: string, help: Help | null): Request {
  const m = message.toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim();
  const scoped = SCOPED.test(m);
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
  const reveal = requestedReveal(m);
  if (reveal) return { kind: "reveal", amount: reveal, scoped };
  const requestedHelp = m.replace(DECLINED_HELP, "");
  if (/\b(hint|clue|nudge)\b/.test(requestedHelp)) return { kind: "hint", scoped };
  if (/\b(?:one|single) (?:input|argument|parameter)\b[^.!?]*\b(?:a |the )?list\b/.test(m) &&
    (/\?$/.test(m) || /^(?:is|does|do|can|should)\b/.test(m))) return { kind: "list_input", scoped };
  const ownWork = /\[\s*-?\d/.test(message) || /\bmy (code|function|method|answer|rule|loop|program)\b/.test(m);
  if (!ownWork && (/\bwhat (is|are|does|do|'s)\b[^?]*\b(mean|for|supposed|remember|represent|purpose)\b|\bwhy (do|does|is|are|would|should)\b|\bi (don'?t|do not) (understand|get) (what|why|the|this|that)\b|\b(explain|teach)\b|\bhow does\b[^?]*\bwork\b|\bwhat'?s the (point|idea|concept)\b/.test(m))) return { kind: "concept", scoped };
  if (requestedHelp !== m) return { kind: "hold", scoped };
  if (/\b(stuck|no idea|(don'?t|do not) know|not sure (how|where|what)|where (do i|to|should i) (start|begin)|\blost\b|confused|can'?t (start|figure)|help me|give up)\b/.test(m)) return { kind: "stuck", scoped };
  return attempt;
}

export function asksWhyItFailed(message: string) {
  const question = message.toLowerCase().trim();
  return /^why[?!.]*$/.test(question) ||
    /\bwhy\s+(?:(?:is|was) (?:it|that|this|my (?:answer|code|method|approach)) (?:wrong|incorrect)|(?:doesn['’]t|didn['’]t) (?:it|that|this) work|(?:did|does) (?:it|that|this) fail|(?:it|that|this) (?:is wrong|fails))\b/.test(question);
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
