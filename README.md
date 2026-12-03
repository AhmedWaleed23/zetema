# Zetema

> **Python practice first. Understand it. Keep the idea yours.**

*Zetema* (Greek *ζήτημα* — "that which is sought; a problem to work out yourself") is a Python-first adaptive practice workspace built so learners can ask for help grounded in their own draft and still be the person who finds and repairs the idea. Students often follow every line of an AI-generated solution while reading it, then stall when they open the next blank problem on their own.

## How It Works

1. **Bring any Python problem** — Paste a prompt, upload a photo, or extract a page from a PDF, then review and confirm the wording before starting.
2. **Ask line-scoped questions & hints** — Highlight a line in the CodeMirror Python editor to ask a narrow question (`Ask about Line N`) or request a hint. Factual questions receive direct answers without spoilers; stuck requests receive one concrete next action without giving away the core decision.
3. **Run real Python locally in Pyodide** — Execute your code on custom inputs or run `Check my attempt`. At intake, the server prepares a private teaching plan whose test cases are cross-checked by executing both a `reference` implementation and an independent `oracle` implementation inside an isolated WebAssembly Python child process.
4. **Apply the reasoning in an unlabelled transfer problem** — Once your repair passes, Zetema generates a fresh exercise targeting the same reasoning decision in a different setting (verified that the original algorithm does *not* accidentally solve it, and that a naive shortcut fails by wrong output rather than crashing). Neither problem reveals the shared concept until your first attempt is checked, and **My Practice** separates unaided first attempts from assisted work.

The original worked-solution self-explanation workflow (with Markdown + KaTeX + MathLive equation editing, private AI review, and optional publication) also remains available in **Library**.

## Key Verification & Pedagogical Modules

| Module | Role |
|---|---|
| [`artifacts/api-server/src/lib/tutor/runner.ts`](artifacts/api-server/src/lib/tutor/runner.ts) | One-shot `Node --permission` + Pyodide WASM sandbox (`env: {}`, no FS writes, JS bridges stripped, `sys.settrace` step cap, 15s kill timeout) |
| [`artifacts/api-server/src/lib/tutor/library.ts`](artifacts/api-server/src/lib/tutor/library.ts) | Execution-trace fault localizer (`earlyReturn`, `initialValue`, lookalike filter) + deterministic `mechanism` / `requirement` / `recognized` prediction classifier |
| [`artifacts/api-server/src/lib/tutor/hints.ts`](artifacts/api-server/src/lib/tutor/hints.ts) | Six callable research-backed pedagogical tools (`prediction`, `contrast`, `self_explanation`, `subgoal`, `analogy`, `clarification`) + independent anti-spoiler hint reviewer (`reviewHint`) |
| [`artifacts/api-server/src/lib/tutor/followup.ts`](artifacts/api-server/src/lib/tutor/followup.ts) | 4-way Pyodide anti-reskin transfer audit (`variantDefects`) + fail-closed locking (`409 followup_fixed`) |

## Architecture & Docs

| Resource | What It Covers |
|---|---|
| [Architecture Overview](docs/ARCHITECTURE.md) | System diagram, backend/frontend module map, 5 verification invariants, and OpenAPI workflow |
| [Build Brief](docs/adaptive-tutor/BUILD-BRIEF.md) | Design spec for scoped tutoring, local Python execution, follow-ups, and My Practice |
| [Research Notes](docs/adaptive-tutor/RESEARCH-NOTES.md) | Cognitive science & CS education rationale (Bastani et al. 2025, Chi et al. 1989) |
| [Acceptance Cases](docs/adaptive-tutor/ACCEPTANCE-CASES.md) | Pedagogical and behavioral acceptance criteria |
| [Python Demo Guide](docs/release-candidate/PYTHON-DEMO.md) | Verified Python walkthrough and honest release caveats |
| [Verification Notes](docs/verification.md) | Auth, storage, quote validation, and rate/cost guardrail verification |

### Workspace Layout

- `artifacts/explainit` — React 19, Vite, Tailwind CSS, CodeMirror 6, KaTeX, MathLive, and PDF.js client *(internal workspace path and `EXPLAINIT_*` env vars kept stable for compatibility)*.
- `artifacts/api-server` — Express 5 API, Clerk authentication boundary, OpenRouter client, SQL budget enforcement, and Pyodide tutor engine (`src/lib/tutor/`).
- `lib/api-spec` — OpenAPI 3.1 contract (`openapi.yaml`) and Orval codegen configuration.
- `lib/api-zod` & `lib/api-client-react` — Generated Zod schemas and React Query hooks shared by server and web client.
- `lib/db` — PostgreSQL pool and Drizzle schema (`src/schema/explainit.ts`).

## Local Development

**Prerequisites:** Node.js 24, `pnpm`, and PostgreSQL.

1. Copy [`.env.example`](./.env.example) and set at minimum `DATABASE_URL` and Clerk keys (`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`). Add `OPENROUTER_API_KEY` for live AI inference.
2. Install workspace dependencies and push the schema to your development database:

   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @workspace/db run push
   ```

3. Build contracts if modified (`pnpm --filter @workspace/api-spec run codegen`), then run the API (`PORT=8080 pnpm --filter @workspace/api-server run dev`) and frontend (`BASE_PATH=/ PORT=22646 pnpm --filter @workspace/explainit run dev`) with an `/api` proxy, or use the local test harness:

   ```sh
   # Terminal 1: API + in-memory image stub + cookie test identity (development/testing only)
   pnpm --filter @workspace/api-server run e2e-server

   # Terminal 2: Frontend dev server proxying /api to the harness
   pnpm --filter @workspace/explainit run e2e-web
   ```

> **Production note:** Built on standard Node.js 24, Express 5, React 19, Pyodide WebAssembly, and PostgreSQL. Schema changes are applied explicitly via Drizzle migrations (no startup-time DDL).

## Verification & Checks

```sh
# Workspace-wide TypeScript checks
pnpm run typecheck

# Client utility checks (equations, KaTeX safety, PDF reconstruction)
pnpm --filter @workspace/explainit run test-equations
pnpm --filter @workspace/explainit run verify-math
pnpm --filter @workspace/explainit run verify-pdf-text

# Full non-live API & Pyodide suite (requires development DATABASE_URL)
pnpm --filter @workspace/api-server run verify
```

Individual tutor suites can also be run directly (`verify-runner`, `verify-tutor-plans`, `verify-class-scenarios`, `verify-tutor`). Live OpenRouter smoke checks (`verify-live-tutor`, `verify-live`, `verify-live-photo`) are opt-in.

## Research Grounding & Honest Limits

- In a field experiment of nearly 1,000 high-school math students, learners given an unguarded GPT-4 tutor scored ~17% worse on an unaided exam than peers who studied without AI, whereas a tutor designed with teacher guardrails closed that gap ([Bastani et al., PNAS 2025](https://doi.org/10.1073/pnas.2422633122)).
- Zetema separates assisted turns from unaided first attempts in **My Practice**, and treats an immediate post-repair transfer problem honestly as *practice in a new context* rather than proof of long-term mastery.
- **Limitations:** While execution checks come from real local Pyodide runs, AI explanations and generated problem wording can still contain mistakes, depend on configured model quotas, and enforce SQL rate/spending ceilings. Checked examples and draft saving remain usable when inference is unavailable.
