export type SolutionSetFeedback = {
  status: "empty" | "unsupported" | "incorrect" | "incomplete" | "correct";
  message: string;
};

type Rational = { numerator: bigint; denominator: bigint };

function decimal(value: string): Rational | null {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = value.replace(/^[+-]/, "").split(".");
  return {
    numerator: BigInt((whole || "0") + fraction) * (negative ? -1n : 1n),
    denominator: 10n ** BigInt(fraction.length),
  };
}

function rationalKey(value: string): string | null {
  const parts = value.split("/");
  if (parts.length > 2) return null;
  const top = decimal(parts[0].trim());
  const bottom = parts.length === 2 ? decimal(parts[1].trim()) : { numerator: 1n, denominator: 1n };
  if (!top || !bottom || bottom.numerator === 0n) return null;
  let numerator = top.numerator * bottom.denominator;
  let denominator = top.denominator * bottom.numerator;
  if (denominator < 0n) { numerator = -numerator; denominator = -denominator; }
  let a = numerator < 0n ? -numerator : numerator;
  let b = denominator;
  while (b !== 0n) { [a, b] = [b, a % b]; }
  return `${numerator / a}/${denominator / a}`;
}

// Deliberately small grammar: numeric sets, optionally with x= and or/and.
// Exact rational comparison avoids rounding a near-answer into a correct root.
// No evaluation of expressions, symbolic equations, or user-provided code.
export function checkSolutionSet(input: string, expected: readonly number[]): SolutionSetFeedback {
  const unsupported: SolutionSetFeedback = {
    status: "unsupported",
    message: "I can’t read that format. Enter numbers separated by commas, such as {2, 5}, or write x = 2 or x = 5. Decimals and fractions are supported; expressions and intervals are not. Your answer has not been marked wrong.",
  };
  if (!input.trim()) return { status: "empty", message: "Enter your solution set before submitting." };
  if (input.length > 256) return unsupported;

  let text = input.trim().replace(/−/g, "-");
  text = text.replace(/^x\s*(?:=|∈|\bin\b)\s*(?=\{)/i, "");
  if (text.startsWith("{") && text.endsWith("}")) text = text.slice(1, -1);
  const tokens = text.split(/\s*(?:,|;|\bor\b|\band\b|∨)\s*/i);
  const keys = tokens.map(token => rationalKey(token.trim().replace(/^x\s*=\s*/i, "").trim()));
  if (keys.some(key => key === null)) return unsupported;

  const entered = new Set(keys as string[]);
  const target = new Set(expected.map(value => `${value}/1`));
  if ([...entered].some(value => !target.has(value))) {
    return { status: "incorrect", message: "At least one value in your set does not satisfy the original equation. Substitute each value to check it." };
  }
  if ([...target].some(value => !entered.has(value))) {
    return { status: "incomplete", message: "Another real solution is missing. Every value you entered works, but your set does not yet include every possibility." };
  }
  return { status: "correct", message: "You found every real solution. Your solution set is complete." };
}

export function isMathematicalSubmission(result: SolutionSetFeedback): boolean {
  return result.status !== "empty" && result.status !== "unsupported";
}
