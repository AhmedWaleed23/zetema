# ExplainIt

A learning community where students explain whole maths and introductory-programming solutions, get private AI feedback, and explicitly publish eligible work.

## Current scope

Milestone 1: managed Clerk sign-in; shared PostgreSQL; three owner-supplied checked problems and labeled example contributions; private saved explanation revisions; server-validated free-only OpenRouter review; explicit publication. Uploads, solution generation, helpful votes, reports, rewards, and leaderboards are Milestone 2 and must not be presented as implemented.

Tagline: Understand it. Explain it. Pass it on.

## Run and verify

- Managed workflows: `artifacts/api-server: API Server` and `artifacts/explainit: web`.
- `pnpm run typecheck` — all packages.
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and validation after contract edits.
- `pnpm --filter @workspace/db run push` — development schema only.
- `pnpm --filter @workspace/api-server run verify-core` — policy and database checks. Creates isolated temporary verification records and cleans them up; never invokes live inference.
- Replit Publish applies managed production schema changes. Never add startup-time DDL. Checked demo content is inserted idempotently on startup, including production.

## Structure

- `artifacts/explainit` — React/Vite frontend, Clerk UI, and protected pages.
- `artifacts/api-server/src/routes/explainit.ts` — authenticated API boundary.
- `artifacts/api-server/src/lib/` — persistence, review policy, supplied prompts, provider calls, checked seeds.
- `lib/api-spec/openapi.yaml` — API source of truth.
- `lib/db/src/schema/explainit.ts` — shared relational schema.
- `attached_assets/ExplainIt_Build_Pack_1793820592669.md` — supplied scope, prompts, and demo fixtures.

## Setup and spending

Clerk was provisioned using Replit-managed authentication. Development and production identity stores are separate; production sign-in must be checked after publishing.

Add `OPENROUTER_API_KEY` in Tools → Secrets (exact name). Never put keys in chat or source. A secret named `ExplainIt` does not enable the provider.

`OPENROUTER_API_KEY` is configured. Server setting `OPENROUTER_MODEL` is currently `google/gemma-4-31b-it:free`, selected from the live catalog with text and JSON response support. If unset, the code defaults to `openrouter/free`. Only that router or `:free` model IDs are allowed. The provider catalog must verify zero prompt/completion prices before a review; every inference request also carries zero price ceilings and disables provider fallbacks. No paid AI is enabled. Without a key/quota, browse checked examples and save drafts; review fails honestly without publication.

Live checks were attempted: `openrouter/free` returned incomplete output and the specific Gemma free model returned a quota/rate-limit error. Neither resulted in approval or publication. A successful live review is not yet verified. The public landing, mobile Clerk sign-in rendering, unauthenticated API rejection, and backend policy/persistence checks were verified; real signed-in sessions and production auth remain unverified.

`artifacts/api-server/tests/live-review.ts` is an explicit free-only owner-run smoke check of the supplied correct maths, essential-error maths, and correct programming fixtures. It stops on provider failure or an unexpected gate result. It never publishes or invents account activity. Do not run it repeatedly while quota is exhausted.

## Usage inspection

The project owner's Database pane exposes `inference_requests`: request status, actual response model when supplied, token usage/cost when provided, and cache hits. Unknown cost stays unknown. These records measure app inference, not Replit Agent/build/deployment usage. Never expose this table through an unprotected app endpoint.

Limits are authoritative SQL counts: 2 uncached requests/minute and 20/day per account, 100/day globally. Requests time out, outputs have byte/token limits, and schema/quotation failures never approve.

## Publication rules

Combined score is computed server-side: round(100 × (0.50 correctness + 0.30 reasoning + 0.20 clarity) / 5). Correctness must be at least 4, combined at least 75, with no material error, reference flag, or uncertainty. These thresholds are not scientifically calibrated.

Edits create a revision and invalidate review. A prior approved public snapshot can remain while the author privately revises. Reference/solution version conflicts block publication. Example contributions are not learner activity or AI-review results; never seed invented learners, votes, or XP.
