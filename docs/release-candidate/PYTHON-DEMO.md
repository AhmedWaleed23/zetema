# Python Demo Candidate

ExplainIt started with a practical observation: a student can follow an AI explanation step by step and still freeze when opening the next problem alone. The first prototype asked learners to explain worked solutions in their own words. The current Python-first prototype lets learners bring their own class problems, ask line-scoped questions grounded in their code draft, verify attempts locally in Pyodide, repair bugs themselves, and test transfer on an unlabelled follow-up task.

## Verified Capabilities

- **Adaptive intake & problem formatting (`submit.tsx`, `problem-text.tsx`):** Accepts pasted problems, photos, and PDF pages with a formatted preview (`EXAMPLE` callouts, lists, inline code pills) while keeping underlying prompt text untouched.
- **Dual-verified Python checking (`plan.ts`, `runner.ts`, `runner-harness.ts`):** Every intake problem builds a cached teaching plan cross-checked by executing both `reference` and independent `oracle` Python implementations inside an isolated Pyodide child process, linking assignment rules to passing/failing test cases.
- **Scoped coaching & prediction before repair (`turn.ts`, `hints.ts`, `library.ts`):** Narrow factual questions receive direct answers without spoilers; hints name one concrete next action without revealing the core decision; failing rules trigger a prediction check on a failing input before allowing edits.
- **Anti-reskin transfer practice (`followup.ts`, `service.ts`):** Generated follow-up tasks verify via Pyodide that (1) the original solution does not already solve all new cases, and (2) the tempting naive `shortcut_code` runs cleanly and returns a wrong answer on at least one case. In live testing with `google/gemini-3.1-flash-lite` across four LeetCode tasks (*Best Time to Buy & Sell Stock*, *Valid Parentheses*, *Longest Substring Without Repeating Characters*, and *Merge Intervals*), all four generated valid follow-up problems that learners solved unaided (`6/6`).
- **Paired transfer timeline (`record.tsx`):** **My Practice** pairs `ORIGINAL → SOLO TRANSFER` attempts, suppresses decision labels while a follow-up has zero attempts (`withheld`), and supports draft re-execution disputes.

## Suggested 3-Minute Demo Walkthrough

1. **Intake (`/submit`):** Paste or upload a classic Python problem (for example, *Best Time to Buy and Sell Stock* or a list/interval assignment) and switch between **Edit** and **Formatted preview**.
2. **Line-scoped help & failed rule (`/practice/:id`):** Write a buggy draft (such as initializing a running best to `0` or stopping early inside a loop), highlight the key line, click **Ask about Line N** or **Hint**, and observe that the tutor keeps the decision open and challenges your assumption with a concrete input trace.
3. **Check & repair:** Run custom inputs or **Check my attempt**, click failing case pills to inspect `Input` vs. `Yours` vs. `Expected`, and repair the bug yourself until checks pass cleanly (`6/6`).
4. **Solo transfer & record (`/record`):** Click **Practice a new problem** to receive an unlabelled variant in a fresh story, solve it unaided (`SOLO TRANSFER`), and open **My Practice** to see the paired timeline and disclosed reasoning decision.

## Public Release Caveats

- Before deploying publicly, verify hosted Clerk authentication, private App Storage uploads (`PRIVATE_OBJECT_DIR`), and outbound network restrictions around the server host (or disable execution with `EXPLAINIT_CODE_RUNNER=off`). See [CANDIDATE-REPORT.md](CANDIDATE-REPORT.md) and [../verification.md](../verification.md).
- Live AI wording and problem generation depend on the configured model and OpenRouter rate/budget limits; fallback draft saving and checked exercises stay functional when inference is unavailable.
