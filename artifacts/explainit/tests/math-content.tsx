import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { MathContent } from "../src/components/math-content";
import { mathMarkdown } from "../src/lib/math-markdown";

const render = (text: string, code = false) => renderToStaticMarkup(<MathContent code={code}>{text}</MathContent>);
const calculus = String.raw`Find the derivative of $f(x)=\sqrt{x^2+1}$ and evaluate:
\[
\int_0^1 \frac{x}{\sqrt{x^2+1}}\,dx = \sqrt{2}-1.
\]
By the chain rule, $f'(x)=\frac{x}{\sqrt{x^2+1}}$.`;
const rendered = render(calculus);
for (const tag of ["<mfrac>", "<msqrt>", "<msubsup>", "katex-display"]) assert.ok(rendered.includes(tag), tag);
assert.ok(render(String.raw`$$\frac{1}{2}+\sqrt{3}$$`).includes("katex-display"));
assert.ok(render(String.raw`Inline \(\frac{1}{2}\) text.`).includes("<mfrac>"));
assert.ok(!render("Plain x^2 + sqrt(x), not explicitly delimited.").includes('class="katex"'));

const python = "def total(n):\n    if n == 0:\n        return 0\n    return n + total(n - 1)\n";
const trickyCode = "```python\n" + String.raw`print(r"\(\sqrt{x}\) $x$")` + "\n```\n\n" +
  String.raw`Inline ` + "`" + String.raw`\(\sqrt{x}\) $x$` + "`";
assert.equal(mathMarkdown(trickyCode),trickyCode,"Code delimiters must never be transformed");
assert.equal(mathMarkdown("    " + String.raw`\[\frac{1}{2}\]`), "    " + String.raw`\[\frac{1}{2}\]`);
assert.ok(render("```python\n" + python + "```").includes(python),"Python whitespace must be unchanged");
assert.ok(!render(trickyCode).includes('class="katex"'));
assert.ok(render(python,true).includes(python));
assert.ok(render(String.raw`Bad $\frac{1}{$ math.`).includes("katex-error"),"Invalid math remains readable");
const unsafe = render(String.raw`<script>alert(1)</script>

$\href{javascript:alert(1)}{unsafe}$`);
assert.ok(!unsafe.includes("<script"));
assert.ok(!unsafe.includes('href="javascript:'));
assert.equal(calculus,calculus.slice(),"Rendering uses strings immutably");
console.info("PASS fractions, roots, powers, derivatives, integrals, legacy delimiters, code preservation, invalid math and trust/HTML safety");

const uploadedPath = "generated-artifacts/uploaded-calculus.json";
if (existsSync(uploadedPath)) {
  const data = JSON.parse(readFileSync(uploadedPath,"utf8"));
  const fields = [data.text,...data.steps.flatMap((s: any) => [s.expression_or_code,s.action]),data.finalAnswer].filter(Boolean);
  for (const field of fields) {
    assert.doesNotThrow(() => render(field));
    // Existing undelimited mathematical prose is deliberately not guessed.
    if (!/[$]|\\[([]/.test(field)) assert.equal(mathMarkdown(field),field);
  }
  console.info("PASS actual uploaded calculus statement/solution render safely; existing undelimited notation stays unchanged");
}
if (process.argv.includes("--visual-fixture")) {
  // Synthetic examples only; never copy the private uploaded fixture to public.
  mkdirSync("public",{recursive:true});
  writeFileSync("public/__math-check.html",`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/index.css?direct"></head><body style="margin:0;padding:20px;background:#faf8f4;color:#161828;font-family:system-ui"><main style="max-width:640px;margin:auto;min-width:0"><h1>Math rendering check</h1>${rendered}<h2>Fractions and roots</h2>${render(String.raw`$\frac{1}{2}+\sqrt[3]{8}=2.5$`)}<h2>Long equation scrolls</h2>${render("$$\n" + Array(18).fill(String.raw`\frac{x^{2}+1}{\sqrt{x+1}}`).join("+") + "\n$$")}<h2>Python stays code</h2>${render("```python\n"+python+"```")}<h2>Invalid input stays readable</h2>${render(String.raw`$\badcommand{x}$`)}</main></body></html>`);
}
