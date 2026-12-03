import { createHash, timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { pool } from "@workspace/db";
import { aiAvailable, paidRoute, reviewModel } from "../lib/openrouter";
import { getRateCaps } from "../lib/inference-budget";
import { clerkEnabled, reviewerAccessEnabled } from "../lib/reviewer-auth";

const router: IRouter = Router();

function providedToken(req: Request): string {
  const q = typeof req.query.token === "string" ? req.query.token : "";
  if (q) return q;
  const auth = req.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return req.get("x-owner-token")?.trim() ?? "";
}

function isAuthorized(req: Request): boolean {
  const expected = process.env.OWNER_METRICS_TOKEN?.trim();
  if (!expected) return false;
  const got = providedToken(req);
  if (!got) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(got).digest();
  return timingSafeEqual(a, b);
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtUsd(n: number): string {
  return `$${Number(n || 0).toFixed(4)}`;
}

function fmtTime(v: string | Date | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

router.get("/owner/metrics", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!isAuthorized(req)) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const paid = paidRoute() ?? paidRoute(process.env.OPENROUTER_VISION_MODEL || reviewModel());
  const caps = getRateCaps();

  const [
    learnersSummary,
    recentLearners,
    sessionsSummary,
    recentSessions,
    turnsSummary,
    turnsByKind,
    plansSummary,
    paidSpend,
    inference24h,
    inferenceBreakdown,
    contentCounts,
  ] = await Promise.all([
    pool.query(`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE id LIKE 'rev_%')::int AS reviewer,
        count(*) FILTER (WHERE id NOT LIKE 'rev_%' AND id NOT LIKE 'e2e-%')::int AS clerk,
        count(*) FILTER (WHERE id LIKE 'e2e-%')::int AS local_e2e,
        count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS last_24h,
        count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS last_1h
      FROM learners
    `),
    pool.query(`
      SELECT
        l.id,
        l.name,
        l.created_at,
        (SELECT count(*)::int FROM tutor_sessions s WHERE s.owner_id = l.id) AS sessions,
        (SELECT count(*)::int FROM tutor_turns t WHERE t.owner_id = l.id) AS turns
      FROM learners l
      ORDER BY l.created_at DESC
      LIMIT 25
    `),
    pool.query(`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE kind = 'original')::int AS original,
        count(*) FILTER (WHERE kind <> 'original')::int AS transfer,
        count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS last_24h,
        count(*) FILTER (WHERE updated_at > now() - interval '1 hour')::int AS active_1h
      FROM tutor_sessions
    `),
    pool.query(`
      SELECT
        id,
        owner_id,
        kind,
        stage,
        revision,
        created_at,
        updated_at,
        left(regexp_replace(problem_text, E'\\s+', ' ', 'g'), 90) AS snippet
      FROM tutor_sessions
      ORDER BY updated_at DESC
      LIMIT 20
    `),
    pool.query(`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS last_24h,
        count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS last_1h
      FROM tutor_turns
    `),
    pool.query(`
      SELECT kind, status, count(*)::int AS count
      FROM tutor_turns
      GROUP BY kind, status
      ORDER BY count DESC, kind, status
    `),
    pool.query(`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE status = 'ready')::int AS ready,
        count(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM tutor_plans
    `),
    pool.query(`
      SELECT
        count(*)::int AS requests,
        COALESCE(sum(CASE WHEN jsonb_typeof(usage->'cost')='number' THEN (usage->>'cost')::numeric ELSE 0 END), 0)::float8 AS usd,
        COALESCE(sum(CASE WHEN jsonb_typeof(usage->'total_tokens')='number' THEN (usage->>'total_tokens')::bigint ELSE 0 END), 0)::bigint AS tokens
      FROM inference_requests
      WHERE NOT cache_hit AND model NOT LIKE '%:free' AND model <> 'openrouter/free'
    `),
    pool.query(`
      SELECT
        count(*)::int AS app_24h,
        count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS app_1h
      FROM inference_requests
      WHERE created_at > now() - interval '1 day' AND NOT cache_hit
    `),
    pool.query(`
      SELECT
        kind,
        model,
        status,
        COALESCE(failure->>'validationCause', failure->>'classification', '') AS cause,
        count(*)::int AS requests,
        count(*) FILTER (WHERE cache_hit)::int AS cache_hits,
        COALESCE(sum(CASE WHEN jsonb_typeof(usage->'cost')='number' THEN (usage->>'cost')::numeric ELSE 0 END), 0)::float8 AS usd
      FROM inference_requests
      GROUP BY kind, model, status, cause
      ORDER BY requests DESC, kind, model, status, cause
    `),
    pool.query(`
      SELECT
        (SELECT count(*)::int FROM problems) AS problems_total,
        (SELECT count(*)::int FROM problems WHERE owner_id IS NOT NULL) AS problems_user,
        (SELECT count(*)::int FROM uploads) AS uploads_total
    `),
  ]);

  const spend = {
    aiEnabled: aiAvailable(),
    paidConfigured: Boolean(paid),
    model: reviewModel(),
    paidRequests: paidSpend.rows[0]?.requests ?? 0,
    paidMaxRequests: paid?.maxRequests ?? null,
    paidUsd: Number(paidSpend.rows[0]?.usd ?? 0),
    paidMaxUsd: paid?.maxUsd ?? null,
    remainingUsd: paid ? Math.max(0, paid.maxUsd - Number(paidSpend.rows[0]?.usd ?? 0)) : null,
    percentUsdUsed: paid && paid.maxUsd > 0 ? Math.min(100, (Number(paidSpend.rows[0]?.usd ?? 0) / paid.maxUsd) * 100) : 0,
    totalTokens: Number(paidSpend.rows[0]?.tokens ?? 0),
    appCallsLast24h: inference24h.rows[0]?.app_24h ?? 0,
    appCallsLast1h: inference24h.rows[0]?.app_1h ?? 0,
  };

  const payload = {
    generatedAt: new Date().toISOString(),
    deployment: {
      reviewerAccessEnabled: reviewerAccessEnabled(),
      clerkEnabled: clerkEnabled(),
      rateCaps: caps,
    },
    accounts: learnersSummary.rows[0],
    sessions: sessionsSummary.rows[0],
    turns: {
      summary: turnsSummary.rows[0],
      byKind: turnsByKind.rows,
    },
    plans: plansSummary.rows[0],
    content: contentCounts.rows[0],
    spend,
    inferenceBreakdown: inferenceBreakdown.rows,
    recentAccounts: recentLearners.rows,
    recentSessions: recentSessions.rows,
  };

  if (req.query.format !== "html") {
    res.json(payload);
    return;
  }

  const pct = spend.percentUsdUsed.toFixed(1);
  const barColor = spend.percentUsdUsed >= 85 ? "#C0392B" : spend.percentUsdUsed >= 60 ? "#B9770E" : "#5B2C6F";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Zetema · Owner Analytics</title>
<style>
  :root { --plum:#5B2C6F; --paper:#FAF7F0; --card:#FFFFFF; --ink:#171B2C; --muted:#5E6375; --line:#E4DDD0; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--paper); color:var(--ink); line-height:1.45; }
  .wrap { max-width:1120px; margin:0 auto; padding:24px 18px 48px; }
  header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; border-bottom:1px solid var(--line); padding-bottom:16px; margin-bottom:22px; }
  h1 { margin:0; font-size:24px; letter-spacing:-0.02em; }
  .badge { display:inline-block; background:#EFE6F4; color:var(--plum); font-weight:700; font-size:12px; padding:4px 10px; border-radius:999px; }
  .meta { color:var(--muted); font-size:13px; }
  .btn { background:var(--plum); color:#fff; border:0; border-radius:999px; padding:8px 16px; font-weight:600; font-size:13px; cursor:pointer; text-decoration:none; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:14px; margin-bottom:20px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:16px 18px; }
  .label { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:var(--muted); }
  .big { font-size:30px; font-weight:800; margin:6px 0 4px; color:var(--ink); }
  .sub { font-size:13px; color:var(--muted); }
  .bar-bg { width:100%; height:10px; background:#EDE7DC; border-radius:999px; overflow:hidden; margin:10px 0 6px; }
  .bar-fill { height:100%; background:${barColor}; width:${pct}%; }
  h2 { font-size:16px; margin:24px 0 10px; }
  table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--line); border-radius:14px; overflow:hidden; font-size:13px; }
  th, td { text-align:left; padding:10px 12px; border-bottom:1px solid #F0EAE0; vertical-align:top; }
  th { background:#F7F3EA; color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:0.05em; }
  tr:last-child td { border-bottom:0; }
  code { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px; background:#F4EFE6; padding:2px 6px; border-radius:6px; }
  .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; background:#F2EDF6; color:var(--plum); }
  .scroll { overflow-x:auto; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <span class="badge">Zetema Live Telemetry</span>
      <h1>Traffic, Accounts &amp; AI Spend</h1>
      <div class="meta">Updated ${esc(fmtTime(payload.generatedAt))} · Reviewer access: <strong>${payload.deployment.reviewerAccessEnabled ? "ON" : "OFF"}</strong> · Clerk: <strong>${payload.deployment.clerkEnabled ? "ON" : "OFF"}</strong></div>
    </div>
    <div>
      <button class="btn" onclick="location.reload()">Refresh now</button>
    </div>
  </header>

  <section class="card" style="margin-bottom:18px;">
    <div class="label">AI Spend Guardrail (${esc(spend.model)})</div>
    <div class="big">${esc(fmtUsd(spend.paidUsd))} <span style="font-size:16px;font-weight:600;color:var(--muted);">/ ${spend.paidMaxUsd !== null ? "$" + spend.paidMaxUsd.toFixed(2) : "No paid cap"}</span></div>
    <div class="bar-bg"><div class="bar-fill"></div></div>
    <div class="sub">
      Paid calls: <strong>${spend.paidRequests}</strong>${spend.paidMaxRequests !== null ? ` / ${spend.paidMaxRequests}` : ""} ·
      Remaining budget: <strong>${spend.remainingUsd !== null ? fmtUsd(spend.remainingUsd) : "—"}</strong> ·
      Tokens: <strong>${spend.totalTokens.toLocaleString()}</strong> ·
      Active caps: <code>${caps.perUserMin}/min</code>, <code>${caps.perUserDay}/user-day</code>, <code>${caps.appDay}/app-day</code> (used 24h: ${spend.appCallsLast24h})
    </div>
  </section>

  <section class="grid">
    <div class="card">
      <div class="label">Total Accounts</div>
      <div class="big">${payload.accounts.total}</div>
      <div class="sub">Reviewer: <strong>${payload.accounts.reviewer}</strong> · Clerk: <strong>${payload.accounts.clerk}</strong> · 24h: <strong>+${payload.accounts.last_24h}</strong></div>
    </div>
    <div class="card">
      <div class="label">Practice Sessions</div>
      <div class="big">${payload.sessions.total}</div>
      <div class="sub">Original: <strong>${payload.sessions.original}</strong> · Transfer: <strong>${payload.sessions.transfer}</strong> · Active 1h: <strong>${payload.sessions.active_1h}</strong></div>
    </div>
    <div class="card">
      <div class="label">Tutor Turns</div>
      <div class="big">${payload.turns.summary.total}</div>
      <div class="sub">Last 24h: <strong>${payload.turns.summary.last_24h}</strong> · Last 1h: <strong>${payload.turns.summary.last_1h}</strong></div>
    </div>
    <div class="card">
      <div class="label">Prepared Plans &amp; Uploads</div>
      <div class="big">${payload.plans.ready} <span style="font-size:15px;font-weight:600;color:var(--muted);">ready</span></div>
      <div class="sub">Plans total: ${payload.plans.total} (failed ${payload.plans.failed}) · User problems: ${payload.content.problems_user} · Photos: ${payload.content.uploads_total}</div>
    </div>
  </section>

  <h2>Recent Accounts (latest 25)</h2>
  <div class="scroll">
    <table>
      <thead><tr><th>Account ID</th><th>Type</th><th>Sessions</th><th>Turns</th><th>Created</th></tr></thead>
      <tbody>
        ${payload.recentAccounts.map((a: any) => `<tr>
          <td><code>${esc(a.id)}</code></td>
          <td><span class="pill">${a.id.startsWith("rev_") ? "Reviewer" : a.id.startsWith("e2e-") ? "Local" : "Clerk"}</span></td>
          <td>${a.sessions}</td>
          <td>${a.turns}</td>
          <td>${esc(fmtTime(a.created_at))}</td>
        </tr>`).join("") || `<tr><td colspan="5">No accounts yet.</td></tr>`}
      </tbody>
    </table>
  </div>

  <h2>Recent Practice Sessions (latest 20)</h2>
  <div class="scroll">
    <table>
      <thead><tr><th>Account</th><th>Kind</th><th>Stage</th><th>Rev</th><th>Problem Snippet</th><th>Updated</th></tr></thead>
      <tbody>
        ${payload.recentSessions.map((s: any) => `<tr>
          <td><code>${esc(s.owner_id)}</code></td>
          <td><span class="pill">${esc(s.kind)}</span></td>
          <td>${esc(s.stage)}</td>
          <td>${s.revision}</td>
          <td>${esc(s.snippet)}</td>
          <td>${esc(fmtTime(s.updated_at))}</td>
        </tr>`).join("") || `<tr><td colspan="6">No sessions yet.</td></tr>`}
      </tbody>
    </table>
  </div>

  <h2>AI Calls Breakdown</h2>
  <div class="scroll">
    <table>
      <thead><tr><th>Kind</th><th>Model</th><th>Status</th><th>Cause</th><th>Calls</th><th>Cache Hits</th><th>USD</th></tr></thead>
      <tbody>
        ${payload.inferenceBreakdown.map((r: any) => `<tr>
          <td>${esc(r.kind)}</td>
          <td><code>${esc(r.model)}</code></td>
          <td>${esc(r.status)}</td>
          <td>${r.cause ? `<code>${esc(r.cause)}</code>` : "—"}</td>
          <td>${r.requests}</td>
          <td>${r.cache_hits}</td>
          <td>${esc(fmtUsd(r.usd))}</td>
        </tr>`).join("") || `<tr><td colspan="7">No AI calls recorded yet.</td></tr>`}
      </tbody>
    </table>
  </div>
</div>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(html);
});

export default router;
