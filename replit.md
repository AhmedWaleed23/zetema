# ExplainIt

A learning community where students explain whole maths and introductory-programming solutions, get private AI feedback, and explicitly publish eligible work.

## Current scope

Managed Clerk sign-in; shared PostgreSQL; checked examples; private saved explanation revisions; strict free-only OpenRouter review; explicit problem sharing and explanation publication; private JPG/PNG upload/transcription confirmation and saved solution generation; helpful votes/undo; private error reports; authoritative XP, badges, levels and real leaderboard.

Tagline: Understand it. Explain it. Pass it on.

## Mathematical presentation

The shared MathContent display component uses Markdown + KaTeX with raw HTML disabled and KaTeX trust disabled. `$...$`, `$$...$$`, and legacy `\\(...\\)` / `\\[...\\]` delimiters are presentation-only. Code regions are protected, long equations scroll locally, and invalid LaTeX remains readable. Never save the display adapter's output, pass it to inference, or use it in exact-quote validation. Undelimited legacy notation is deliberately not guessed or regenerated. Future solution instructions request properly delimited LaTeX; formatting existing content makes no AI calls.

The existing source editor has an Insert equation dialog using MathLive and an always-visible live preview. The dialog remembers/replaces the textarea selection, restores the caret, and inserts delimited source text, not HTML. Its structure buttons support fractions, powers/subscripts, roots, grouping, operators, inequalities and calculus. MathLive is pinned; its matching fonts are vendored under the frontend public directory and served locally. When upgrading MathLive, update those fonts from the same package. Sounds are disabled. `pnpm --filter @workspace/explainit run test-equations` checks exact source insertion, selection handling, limits and Python isolation.

`pnpm --filter @workspace/explainit run verify-math` checks rendering, code isolation, invalid input and HTML/trust restrictions. A synthetic 390px visual check confirmed integral/fraction/root rendering and local equation scrolling. The existing uploaded calculus statement and solution were checked read-only: they contain no math delimiters, render without errors, and stay unchanged rather than being automatically converted.

## Run and verify

- Managed workflows: `artifacts/api-server: API Server` and `artifacts/explainit: web`.
- `pnpm run typecheck` — all packages.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and validation after contract edits.
- `pnpm --filter @workspace/db run push` — development schema only.
- `pnpm --filter @workspace/api-server run verify-core` — policy and database checks. Creates isolated temporary verification records and cleans them up; never invokes live inference.
- `pnpm --filter @workspace/api-server run verify-quotes` — deterministic LaTeX/Unicode/newline, quote-only repair, failure persistence and revision-race regressions. Uses an isolated fake provider, not live approval.
- `pnpm --filter @workspace/api-server run verify-community` — image validation, privacy, concurrent votes/publications, XP caps/undo, reports and revision protections. Isolated policy fixtures are deleted; they are not live inference evidence.
- `pnpm --filter @workspace/api-server run verify` — every routine API check in one command (the ones below, in order). Never calls a live provider.
- `pnpm --filter @workspace/api-server run verify-runner` — real executions in the isolated Python runner: return versus print, errors with line numbers, runaway loops, output limits, refused imports and recovery after a killed run.
- `pnpm --filter @workspace/api-server run verify-tutor-plans` — plan checking, run evidence, reply validation and follow-up validation on the authored exercises in `tests/fixtures/`, with real executions and hand-derived expectations.
- `pnpm --filter @workspace/api-server run verify-tutor` — tutor service against the development database with a scripted model and the real runner: automatic preparation, versions, actions, conversations, assessment, independent practice, the record, failures, two tabs, isolation and sessions from the earlier build.
- `pnpm --filter @workspace/api-server run verify-live-tutor` — explicit live check of one whole tutor journey on an unseen problem (about 8 free requests, paced to the 2-per-minute limit). Exits with BLOCKED when no authorized provider is configured; a scripted provider cannot satisfy it.
- `pnpm --filter @workspace/api-server run verify-review-recovery` — fixture reproductions of unusable review feedback, a failed quote repair and a provider limit on the legacy review screen.
- `pnpm --filter @workspace/api-server run e2e-server` with `pnpm --filter @workspace/explainit run e2e-web` — local UI harness only: the real pages and routes with a cookie identity instead of Clerk and in-memory image storage. `HARNESS_PROVIDER=fixture` adds a scripted provider. It refuses to start in production and is not part of the production build.
- `pnpm --filter @workspace/explainit run verify-pdf-text` — PDF page text reconstruction keeps indentation levels and comparison operators and separates numbered exercises. PDF intake is browser-only (`pdfjs-dist`, loaded on demand): one PDF up to 10 MB and 30 pages; a page with selectable text is copied in without AI, and a scanned page is rendered to a PNG of at most 2000 px and sent through the existing private image route.
- `pnpm --filter @workspace/api-server run verify-live` and `verify-live-photo` — explicit, bounded, free-only provider smoke checks; never run repeatedly against a failing/exhausted provider.
- Replit Publish applies managed production schema changes. Never add startup-time DDL. Checked demo content is inserted idempotently on startup, including production.

## Structure

- `artifacts/explainit` — React/Vite frontend, Clerk UI, and protected pages.
- `artifacts/api-server/src/routes/explainit.ts` — authenticated API boundary.
- `artifacts/api-server/src/lib/` — persistence, review policy, supplied prompts, provider calls, checked seeds.
- `artifacts/api-server/src/lib/tutor/` — the practice tutor. `plan.ts` prepares and checks a private teaching plan per confirmed problem version; `runner.ts` runs Python in a separate permission-restricted Node process hosting Pyodide; `turn.ts` gathers run evidence and validates each model reply; `followup.ts` validates generated practice problems; `service.ts` holds sessions, turns, reveals and the practice record; `reviewed.ts` holds hand-written plans for two library problems. Responses never include the plan, unrevealed steps or what a new problem was chosen to exercise.
- `lib/api-spec/openapi.yaml` — API source of truth.
- `lib/db/src/schema/explainit.ts` — shared relational schema.
- `attached_assets/ExplainIt_Build_Pack_1793820592669.md` — supplied scope, prompts, and demo fixtures.

## Setup and spending

Clerk was provisioned using Replit-managed authentication. Development and production identity stores are separate; production sign-in must be checked after publishing.

Add `OPENROUTER_API_KEY` in Tools → Secrets (exact name). Never put keys in chat or source. A secret named `ExplainIt` does not enable the provider.

`OPENROUTER_API_KEY` is configured. `OPENROUTER_MODEL` and `OPENROUTER_VISION_MODEL` select `nvidia/nemotron-3.5-super-vl:free`, verified in the live zero-priced catalog with image and structured-output support. If unset, review defaults to `openrouter/free`. Only that router or `:free` IDs are allowed. Every catalog price must be zero; every completion has zero price ceilings, parameter-capable provider routing and no automatic fallback. Strict JSON schemas are sent where supported and all responses/quotes are validated server-side. A read-only key check prevents inference when daily quota or an account/key budget is confirmed exhausted. There are no automatic retries.

Live checks on 2026-11-04: account diagnostics reported 49/50 free requests remaining; Gemma returned provider-specific HTTP 429, not confirmed daily exhaustion. One alternative free model initially returned invalid feedback; after adding its supported strict response schema, the supplied correct maths and programming explanations passed (100/100 each), and the essential divide-by-x error failed (18/100, material error). The real photo/transcription/confirmed-solution chain returned total(4)=10; repeating generation reused the saved result without inference. See `docs/verification.md` for evidence and limits. Production auth is unverified until the owner publishes.

`artifacts/api-server/tests/live-review.ts` is an explicit free-only owner-run smoke check of the supplied correct maths, essential-error maths, and correct programming fixtures. It stops on provider failure or an unexpected gate result. It never publishes or invents account activity. Do not run it repeatedly while quota is exhausted.

## Usage inspection

Set server-only `EXPLAINIT_OWNER_ID` to the owner's verified Clerk user ID separately in development and production (identity stores differ). No first-sign-in or client-supplied admin grant exists. That account sees aggregate usage diagnostics on Leaderboard; all other accounts get HTTP 403 from `/api/diagnostics`. No private content, user identifiers or feedback are included. The Database pane also exposes `inference_requests`: status, safe failure classifications, actual response model when supplied, usage/cost and cache hits. Unknown cost stays unknown. These are app inference records, not Replit Agent/build/deployment usage.

Limits are authoritative SQL counts: 2 uncached requests/minute and 20/day per account, 100/day globally. Requests time out, outputs have byte/token limits, and schema/quotation failures never approve.
These are rolling windows, not midnight resets, and count failed/pending attempts across all inference kinds, including repairs. HTTP 429 identifies each blocking scope, supplies a calculated `Retry-After` header, and displays retry seconds plus the UTC retry time. When multiple caps apply, retry is the latest required expiry. `pnpm --filter @workspace/api-server run verify-budget` checks these calculations using transaction-local fixtures.

Quote validation uses NFC plus whitespace-run normalization only; never NFKC, equation rendering, symbol substitution or fuzzy matching. Quotations must remain short contiguous substrings of the immutable submitted revision. One failed-quotation repair is allowed, with its own SQL inference reservation and the same free-only/preflight restrictions. It may change quotes only, never scores, findings or flags. Invalid repairs leave the draft unavailable and unapproved. Operational diagnostics contain validation paths/classifications, not learner text or model quotations.

Repair responses now use a strict replacements-only schema with an allowlist of failed quote paths; the server reconstructs the original assessment without regrading. Unknown/duplicate/missing paths, added score fields and non-source quotes fail closed. Review-in-progress protection covers up to three minutes so a bounded initial call plus repair cannot overlap a new review of the same revision.

Upload reservations have the same daily/global/minute limits, independently of AI requests. Bytes go directly into private App Storage, never SQL or static assets. Before transcription the server checks actual size/magic and performs bounded full image decoding (16M pixels, single image), stripping metadata for inference. No public raw-image route exists. Possession of another account's upload ID does not grant transcription access. Removed images are not automatically made public.

## Publication rules

Combined score is computed server-side: round(100 × (0.50 correctness + 0.30 reasoning + 0.20 clarity) / 5). Correctness must be at least 4, combined at least 75, with no material error, reference flag, or uncertainty. These thresholds are not scientifically calibrated.

Edits create a revision and invalidate review. A prior approved public snapshot can remain while the author privately revises. Reference/solution version conflicts block publication. Example contributions are not learner activity or AI-review results; never seed invented learners, votes, or XP.

Provider/transport/invalid/incomplete responses persist as `review_unavailable` with no scores. Legacy null-assessment `review_uncertain` records are presented as unavailable without rewriting public snapshots. `review_uncertain` requires a completed assessment. Publication requires a shared problem; raw images stay private after sharing. Under-review reported snapshots are excluded from Recommended; Newest retains the label. A fresh valid assessment followed by explicit republishing can resolve reports on that same version; older cached feedback cannot clear a newer report.

Awards: one 20-XP publication record per author/problem; currently eligible distinct other-account votes add 2 XP each, capped at 20 per author/problem. Votes bind the public revision; replacement publication clears old-version votes. Undo recalculates XP. Badges use qualifying publication/reasoning records and distinct current helpers. Ties sort by stable account ID, never fabricated engagement.

## Owner-controlled publishing

The project is published at https://explain-it-learning-hub.replit.app (confirmed through deployment metadata on 2026-11-04). Workspace changes still require owner-controlled republishing. Do not deploy automatically. After merging, install dependencies and apply development schema through the post-merge script. Replit Publish must apply production schema changes; never run development setup or startup DDL against production.

Before publishing, verify production secrets/settings: OpenRouter key, free model IDs, private App Storage configuration, managed Clerk production configuration, and optional production `EXPLAINIT_OWNER_ID`. Publish through Replit's supported flow, inspect its schema changes, then test production sign-in with two accounts, private data isolation, upload CORS/access, review/share/publish, vote/undo and rewards on the actual published URL. Development success does not verify production identity or storage.
