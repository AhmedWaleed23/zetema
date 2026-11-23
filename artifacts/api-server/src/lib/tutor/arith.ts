// Bounded arithmetic over number literals and named numbers. This is a fixed grammar,
// not code execution: learner text that does not parse yields null, never a verdict.
type Token = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(source: string): Token[] | null {
  const tokens: Token[] = [];
  const re = /\s*(\d+(?:\.\d+)?|[A-Za-z_]\w*|\*\*|\/\/|[-+*/%()])/y;
  let at = 0;
  while (at < source.length) {
    if (/^\s*$/.test(source.slice(at))) break;
    re.lastIndex = at;
    const m = re.exec(source);
    if (!m) return null;
    at = re.lastIndex;
    const raw = m[1]!;
    if (/^\d/.test(raw)) tokens.push({ t: "num", v: Number(raw) });
    else if (/^[A-Za-z_]/.test(raw)) tokens.push({ t: "id", v: raw });
    else tokens.push({ t: "op", v: raw });
  }
  return tokens;
}

export function evalArithmetic(source: string, vars: Record<string, number> = {}): number | null {
  if (source.length > 200) return null;
  const parsed = tokenize(source);
  if (!parsed || !parsed.length || parsed.length > 60) return null;
  const tokens = parsed;
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  class Bad extends Error {}
  const atom = (): number => {
    const tok = tokens[i++];
    if (!tok) throw new Bad();
    if (tok.t === "num") return tok.v;
    if (tok.t === "id") { if (!(tok.v in vars)) throw new Bad(); return vars[tok.v]!; }
    if (tok.v === "(") { const v = sum(); if (!isOp(")")) throw new Bad(); i++; return v; }
    throw new Bad();
  };
  const unary = (): number => {
    if (isOp("-")) { i++; return -unary(); }
    if (isOp("+")) { i++; return unary(); }
    const base = atom();
    if (isOp("**")) {
      i++;
      const exp = unary();
      if (Math.abs(exp) > 64) throw new Bad();
      return base ** exp;
    }
    return base;
  };
  const product = (): number => {
    let v = unary();
    while (isOp("*") || isOp("/") || isOp("//") || isOp("%")) {
      const op = (tokens[i++] as { v: string }).v;
      const r = unary();
      if (op === "*") v *= r;
      else {
        if (r === 0) throw new Bad();
        // Python semantics: floor division, and a remainder that takes the divisor's sign.
        v = op === "/" ? v / r : op === "//" ? Math.floor(v / r) : v - r * Math.floor(v / r);
      }
    }
    return v;
  };
  function sum(): number {
    let v = product();
    while (isOp("+") || isOp("-")) { const op = (tokens[i++] as { v: string }).v; const r = product(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  try {
    const value = sum();
    return i === tokens.length && Number.isFinite(value) ? value : null;
  } catch { return null; }
}

export function formatNumber(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6);
}
