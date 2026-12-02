# ExplainIt Architecture

This document maps the repository modules, execution boundaries, and pedagogical invariants so contributors and reviewers can navigate the codebase quickly.

## System Overview

```mermaid
flowchart LR
  UI["React Client (artifacts/explainit)"] -->|"Clerk JWT + JSON (/api/*)"| API["Express API (artifacts/api-server)"]
  API -->|"Drizzle / SQL state & budgets"| DB["PostgreSQL (lib/db)"]
  API -->|"Permission-restricted Node child"| PY["Pyodide Wasm Runner (runner.ts / runner-harness.ts)"]
  API -->|"Strict JSON Schema + SQL budget check"| AI["OpenRouter LLM & Vision"]
  UI -->|"In-browser PDF text / PNG extraction"| PDF["pdfjs-dist"]
```

## Module Map

### Backend Tutor Engine (`artifacts/api-server/src/lib/tutor/`)

| File | Responsibility |
|---|---|
| `service.ts` | Session lifecycle (`startSession`, `saveDraft`, `updateProblem`), turn orchestration (`submitTurn`), worked-step reveals, follow-up defect repair loop (`startFollowUp`), `My Practice` timeline (`learningRecord`), and re-execution disputes (`disputeRecord`). |
| `plan.ts` | Teaching plan generation (`ensurePlan`, `retryPlan`), strict Zod plan schema, PostgreSQL caching by problem version, and dual-implementation Python check verification (`checkPlan`). |
| `turn.ts` | Runs learner drafts against verified cases (`gatherEvidence`), handles model prompt/schema validation (`TUTOR_PROMPT`, `validateTutor`), and stamps real execution metrics onto replies (`evidenceOnly`, `runnerOutcome`). |
| `followup.ts` | Generates fresh unlabelled transfer problems (`FOLLOW_PROMPT`), repairs recoverable code/case defects (`FOLLOW_REPAIR_PROMPT`), and rejects trivial reskins (`variantDefects`). |
| `hints.ts` | Detects concrete-next-step and trace requests, drafts grounded hint options, and reviews/revises hints that leak answers before showing them. |
| `library.ts` | **Pedagogical misconception catalog** (`choose-initial-value`, `sufficient-evidence-to-return`, `loop-boundary`, `mutate-vs-return`, etc.): separates `mechanism` misunderstandings from `requirement` gaps and `recognized` slips using execution contrast + learner predictions. |
| `reviewed.ts` | **Hand-authored seed teaching plans** for built-in sample problems, stored in the same plan format and verified by the same Pyodide harness before use. |
| `runner.ts` | Spawns a fresh, permission-restricted Node child process per execution job (`--permission`, no filesystem writes, no child processes/workers, blocked `fetch`/`WebSocket`, wall-clock kill). |
| `runner-harness.ts` | In-Pyodide Python harness (`HARNESS`): stdlib allowlist, JavaScript bridge removal (`js`/`pyodide_js`), `sys.settrace` step limit (`_StepLimit`), bounded stdout (`_Out`), variable trace capture, and exact/sequence/unordered comparison modes (`_same`). |
| `check-scenario.ts` | Structured scenario schema and formatting for stateful class/method checks (`setup` + `observe` + `expectation`). |

### API Boundary, Persistence & Guardrails (`artifacts/api-server/src/lib/` & `src/routes/`)

- `routes/explainit.ts` — Authenticated API router (`Clerk` user check, same-origin mutation guard, Zod request/response parsing).
- `openrouter.ts` — Live model catalog verification, free-only enforcement (`max_price: 0` unless owner-approved paid route is explicitly enabled with ceilings), read-only `/key` quota preflight, and provider failure classification.
- `inference-budget.ts` — Authoritative PostgreSQL rate and spend reservations (per-account, global, and paid ceilings).
- `review-policy.ts`, `review-service.ts`, `explanation-store.ts`, `problem-service.ts`, `community-service.ts`, `seed.ts` — Legacy worked-solution review workflow (exact-quote validation, private upload validation, explicit publishing, XP, and community library).

### Web Client (`artifacts/explainit/src/`)

- `pages/submit.tsx` — Problem intake (pasted text, private photo upload/transcription confirmation, browser-only PDF text/scan extraction via `lib/pdf-text.ts`) with Edit / Formatted Preview toggle.
- `pages/workspace.tsx` — Split-screen practice workbench: collapsible formatted statement, CodeMirror 6 Python editor (`components/attempt-editor.tsx`) with floating `Ask about Line N | Hint` pill, interactive test-case pills, and scoped coaching rail (`components/workspace/reply.tsx`).
- `pages/record.tsx` — `My Practice` timeline pairing `ORIGINAL → Transfer → SOLO TRANSFER` cards, compact first-attempt metrics, collapsible methodology, and self-recheck dispute flow.
- `components/workspace/problem-text.tsx` — Editorial typography parser (structured `EXAMPLE` callouts, lists, and inline Python token pills) that never alters stored prompt text.
- `components/brand.tsx` — Centralized `APP_NAME` and `APP_TAGLINE` constants for single-point rebranding alongside `artifacts/explainit/index.html`.

## Core Safety & Pedagogical Invariants

1. **Isolated Python Execution:** Untrusted student and LLM-generated Python never runs inside the Express API process. Every execution runs inside a one-shot Node child process hosting Pyodide with JS bridges stripped (`runner.ts` / `runner-harness.ts`), and can be disabled cleanly with `EXPLAINIT_CODE_RUNNER=off`.
2. **Dual-Implementation Plan Verification:** Every generated teaching plan must define both a `reference` implementation and an independent `oracle` implementation. Only cases where both agree become verified checks; uncheckable style constraints are surfaced explicitly rather than faked.
3. **Fail-Closed Tutor & Quote Validation:** Execution results in tutor replies are stamped directly by the server from Pyodide output—never trusted from LLM prose. Schema/policy validation prevents answer leaks and bounds quoted substrings (`validateTutor`).
4. **Anti-Reskin & Shortcut-Resistant Follow-Ups:** Generated transfer problems (`variantDefects` in `followup.ts`) are executed against **both** the original problem's reference solution (rejecting reskins where the old solution already passes every new case) **and** a runnable `shortcut_code` (requiring the tempting naive shortcut to fail by returning a wrong answer rather than raising an error).
5. **Anti-Cueing Record Withholding:** While a generated follow-up session has `0` checked attempts, `learningRecord()` marks both parent and child entries `withheld: true` and suppresses the target `decision` label so students cannot read which reasoning concept is being tested before trying on their own.

## API Contract Workflow

`lib/api-spec/openapi.yaml` is the source of truth for REST endpoints and schemas. After editing `openapi.yaml`, regenerate both shared packages (`@workspace/api-zod` and `@workspace/api-client-react`) and rebuild declaration files before typechecking apps:

```sh
pnpm --filter @workspace/api-spec run codegen
pnpm run typecheck
```
