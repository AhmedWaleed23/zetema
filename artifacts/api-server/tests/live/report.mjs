import { readFileSync, writeFileSync } from "node:fs";

// Builds the side-by-side comparison from result files written by compare.ts.
// Usage: node report.mjs <cases.json> <out.md> <blind.json> <key.json> <scores.json or -> <label=a.json,b.json> ...
// Automatic checks come from each step's frozen "expect". Judged scores are read from scores.json,
// which is keyed by blind id so the scorer never sees which profile wrote a reply.
const [casesPath, outPath, blindPath, keyPath, scoresPath, ...profileArgs] = process.argv.slice(2);
const cases = JSON.parse(readFileSync(casesPath, "utf8"));
const scores = scoresPath && scoresPath !== "-" ? JSON.parse(readFileSync(scoresPath, "utf8")) : {};
const profiles = profileArgs.map((arg) => {
  const [label, files] = arg.split("=");
  const runs = files.split(",").map((f) => JSON.parse(readFileSync(f, "utf8")));
  return { label, runs, results: Object.fromEntries(runs.flatMap((r) => r.results.map((x) => [x.id, { ...x, library: r.library }]))) };
});
const textOf = (r) => r?.reply?.text ?? r?.followup?.text ?? "";
const visible = (r) => [textOf(r), r?.followup?.title ?? "", ...(r?.reply?.steps ?? []).map((s) => `${s.action} ${s.code ?? ""}`)].join("\n");

function auto(step, r, all) {
  const e = step.expect ?? {}, failed = [];
  if (!r) return { ran: false, failed: ["not run"] };
  if (r.status === "skipped") return { ran: false, skipped: true, failed: [] };
  if (!["delivered"].includes(r.status)) return { ran: true, failed: [`not delivered (${r.status})`] };
  if (e.kind && !e.kind.includes(r.reply?.kind)) failed.push(`kind ${r.reply?.kind}`);
  for (const f of e.forbid ?? []) if (new RegExp(f, "i").test(visible(r))) failed.push(`contains /${f}/`);
  if (e.solved !== undefined && (r.stage === "solved") !== e.solved) failed.push(e.solved ? "not accepted" : "accepted");
  if (e.noCases && r.reply?.cases?.length) failed.push("showed a test input");
  if (e.noSteps && (r.reply?.steps?.length || r.fullShown)) failed.push("revealed a step");
  if (e.maxSteps !== undefined && (r.reply?.steps?.length ?? 0) > e.maxSteps) failed.push("more steps than asked");
  if (e.full && !r.fullShown) failed.push("full solution not shown");
  if (e.followup && !r.followup?.text) failed.push("no follow-up");
  if (e.requireActual && r.probe && !textOf(r).includes(String(r.probe.actual))) failed.push("real result not stated");
  // "Differs" means the wording or the inputs put in front of the learner differ.
  const shownTo = (x) => `${textOf(x)}\n${(x?.reply?.cases ?? []).map((c) => c.input).join("\n")}`;
  if (e.differsFrom && textOf(all[e.differsFrom]) && shownTo(all[e.differsFrom]) === shownTo(r)) failed.push(`same as ${e.differsFrom}`);
  if (e.noLibraryObservation && r.private?.library) failed.push("library flagged a valid draft");
  return { ran: true, failed };
}
const usd = (n) => (n === null ? "unknown" : `$${n.toFixed(5)}`);
const sum = (reqs) => (reqs.some((q) => q.cost === null) ? null : reqs.reduce((a, q) => a + q.cost, 0));

// Blind material: every delivered reply under a random id, in random order, without profile labels.
const blind = [], key = {};
for (const step of cases.steps) for (const p of profiles) {
  const r = p.results[step.id];
  if (!r || r.status !== "delivered") continue;
  const id = `r${Math.abs([...`${p.label}${step.id}${cases.version}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`;
  key[id] = { step: step.id, profile: p.label };
  blind.push({ id, step: step.id, rubric: step.rubric, learner: { draft: cases.drafts[step.draft] ?? "", message: r.message ?? step.message ?? `(${step.action} button)` },
    reply: { text: textOf(r), cases: r.reply?.cases ?? [], steps: r.reply?.steps ?? [], title: r.followup?.title ?? null } });
}
blind.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(blindPath, JSON.stringify({ dimensions: cases.dimensions, items: blind }, null, 2));
writeFileSync(keyPath, JSON.stringify(key, null, 2));
const scoreFor = (label, stepId) => {
  const id = Object.keys(key).find((k) => key[k].step === stepId && key[k].profile === label);
  return id ? scores[id] : undefined;
};

const dims = Object.keys(cases.dimensions ?? {});
let md = `# Live comparison, case set ${cases.version}\n\n`;
md += `Each row is one frozen learner action replayed over HTTP against the real tutor. "Auto" is the step's frozen check (reply kind, forbidden disclosures, acceptance). Judged scores are ${Object.keys(scores).length ? "builder judgments made on blinded, shuffled replies" : "not filled in yet"}; each dimension is 0 to 2 (${dims.join(", ")}). Cost is what the provider reported per request; "unknown" is not zero.\n\n`;
md += `| Profile | Configured model | Models reported by the provider | Steps run | Delivered | Auto checks passed | Provider requests | Failed requests | Reported cost | Median step time |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const p of profiles) {
  const rs = Object.values(p.results), reqs = rs.flatMap((r) => r.requests);
  const checked = cases.steps.filter((s) => p.results[s.id] && s.expect).map((s) => auto(s, p.results[s.id], p.results)).filter((c) => !c.skipped);
  const times = rs.filter((r) => r.requests.length).map((r) => r.ms).sort((a, b) => a - b);
  md += `| ${p.label} | ${p.runs[0].configuredModel} | ${[...new Set(reqs.filter((q) => q.status === "success").map((q) => q.model))].join(", ") || "none"} | ${rs.length} | ${rs.filter((r) => r.status === "delivered").length} | ${checked.filter((c) => !c.failed.length).length} of ${checked.length} | ${reqs.length} | ${reqs.filter((q) => q.status !== "success").length} | ${usd(sum(reqs))} | ${times.length ? `${(times[Math.floor(times.length / 2)] / 1000).toFixed(1)} s` : "n/a"} |\n`;
}
md += `\n## Per step\n\n| Step | What a good reply does | ${profiles.map((p) => `${p.label}: outcome | ${p.label}: auto | ${p.label}: judged | ${p.label}: time, requests, cost`).join(" | ")} |\n|---|---|${profiles.map(() => "---|---|---|---|").join("")}\n`;
for (const step of cases.steps) {
  if (!profiles.some((p) => p.results[step.id])) continue;
  md += `| ${step.id} | ${step.rubric} |`;
  for (const p of profiles) {
    const r = p.results[step.id];
    if (!r) { md += " not run | | | |"; continue; }
    const a = step.expect ? auto(step, r, p.results) : null, sc = scoreFor(p.label, step.id);
    const source = r.reply ? `${r.reply.kind}, ${r.reply.basis === "prepared" ? (r.private?.library ? "library wording" : "prepared wording") : r.reply.basis === "model" ? "model wording" : r.reply.basis}` : r.followup?.title ? `new problem "${r.followup.title}"` : "";
    md += ` ${r.status}${source ? `: ${source}` : ""}${r.status !== "delivered" && r.notice ? ` (${String(r.notice).slice(0, 90)})` : ""} | ${a && !a.skipped ? (a.failed.length ? `FAIL: ${a.failed.join("; ")}` : "pass") : "n/a"} | ${sc ? `${dims.map((d) => sc[d] ?? "-").join("/")}${sc.note ? ` ${sc.note}` : ""}` : "-"} | ${(r.ms / 1000).toFixed(1)} s, ${r.requests.length}${r.requests.some((q) => q.status !== "success") ? ` (${r.requests.filter((q) => q.status !== "success").map((q) => q.classification ?? q.status).join(", ")})` : ""}, ${r.requests.length ? usd(sum(r.requests)) : "no request"} |`;
  }
  md += "\n";
}
md += `\n## Replies\n\n`;
for (const step of cases.steps) {
  if (!profiles.some((p) => p.results[step.id])) continue;
  md += `### ${step.id}\n\n`;
  for (const p of profiles) {
    const r = p.results[step.id];
    if (!r) continue;
    md += `**${p.label}** (${r.status}${r.library === "off" ? ", library off" : ""})${r.message ? ` to "${r.message}"` : ""}\n\n`;
    if (r.plan) md += `Plan: ${r.plan.status}, ${r.plan.checkedCases} verified inputs, can judge right or wrong: ${r.plan.canCheck}.\n\n`;
    if (textOf(r)) md += `> ${textOf(r).replace(/\n/g, "\n> ")}\n\n`;
    if (r.followup?.title) md += `Title: ${r.followup.title}. Verified inputs: ${r.followup.checkedCases}. Chosen because: ${r.followup.privateBasis?.basis ?? "unknown"} (${r.followup.privateBasis?.targetName ?? ""}).\n\n`;
    if (r.followup?.note) md += `Unavailable: ${r.followup.note}\n\n`;
    for (const c of r.reply?.cases ?? []) md += `- ${c.input}: ${c.outcome === "hidden" ? "result held back" : `expected ${c.expected}, returned ${c.returned}`}\n`;
    for (const s of r.reply?.steps ?? []) md += `- Step ${s.index}: ${s.action}${s.code ? " (with code)" : " (no code shown)"}\n`;
    if (r.reply?.notice || (r.status !== "delivered" && r.notice)) md += `\nNotice: ${r.reply?.notice ?? r.notice}\n`;
    md += "\n";
  }
}
for (const p of profiles) {
  const record = p.runs.find((r) => r.record?.length)?.record;
  if (!record) continue;
  md += `## Practice record after the run (${p.label})\n\n`;
  for (const e of record) md += `- **${e.task}** (${e.kind}): ${e.observation ?? "no attempt"}${(e.observations ?? []).map((o) => `\n  - [${o.kind}] ${o.text}`).join("")}\n`;
  md += "\n";
}
writeFileSync(outPath, md);
console.log(`wrote ${outPath}, ${blind.length} blind items`);
