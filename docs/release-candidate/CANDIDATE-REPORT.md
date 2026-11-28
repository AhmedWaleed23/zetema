# ExplainIt release candidate: what was built, what was verified, what is still open

Written by Claude for the owner's review. Candidate branch `release/claude-candidate`, cut from `91565dc` on `handoff/release-candidate` (the tested source `e577078` is an ancestor). The last code commit is `5edc173`; commits after it only add this report and evidence files.

## Read this first: P0 gates that are not closed

| Gate                                                               | State                                                                                                                                                                                                                    | What closes it                                                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Reserved assignment (Assignment 11) comparison                     | **Unverified.** The evaluator is frozen and runnable; the assignment was never requested, searched for or seen.                                                                                                          | Owner fills `tests/live/holdout-template.json` outside the checkout and runs `holdout.sh` (commands below). |
| Free-model pass at the final revision                              | **Incomplete.** A full free pass ran at `4957ac5`. The rerun at `dbaacba` reached OpenRouter's daily free-model quota (50 requests a day on this account) after 10 of 18 steps; nothing later ran on the free model.     | Rerun `run.sh free ...` after 00:00 UTC. About 20 requests.                                                 |
| Intended host (Replit, real Clerk, App Storage, managed workflows) | **Not run.** No access. Every browser and API check here used the local harness identity and in-memory image storage.                                                                                                    | Owner runs the two-reviewer rehearsal on the deployment.                                                    |
| Outbound network restriction around the code runner                | **Verified locally only.** The runner refuses files, subprocesses, sockets and the JavaScript bridge, and passes its checks in a container with networking removed. The intended host's egress rules were not inspected. | Restrict egress at the host, or set `EXPLAINIT_CODE_RUNNER=off` for a public launch.                        |
| Independent scoring and real learners                              | **None.** Every learner in this report is synthetic. Judged scores are mine, made on shuffled replies; some replies reveal their profile by their wording.                                                               | A second scorer uses `results/blind.json`; the owner runs the pilot kit.                                    |
| Follow-up naming                                                   | **One live defect observed.** Gemini's accepted follow-up was titled "Deepest Trench" and asked for the smallest depth. The new self-check did not catch it.                                                             | Owner decision: add a separate wording review call (one more request per follow-up) or accept the risk.     |

Nothing here supports a claim about learning or retention.

## What changed in this candidate

- **Diagnosis library with two entries** (`src/lib/tutor/library.ts`): choosing an initial value, and deciding when the evidence is enough to return. A failed check plus a pattern in the code only opens a question. On a hint request the learner gets two real inputs with the results held back and is asked to predict. Their stated values are compared with the real run, and that comparison, not a model label, decides which of three readings applies: they misread what the code does, they take the wrong output to be right, or they already see the mismatch. Each reading gets different help. `EXPLAINIT_DIAGNOSIS_LIBRARY=off` switches it off for replays.
- **Opt-in paid test route** (`src/lib/openrouter.ts`, `inference-budget.ts`): off by default. It needs `EXPLAINIT_PAID_INFERENCE=1`, an allowlisted model and both a request and a dollar ceiling. The catalog price is sent as the price ceiling, the free-model quota check cannot block it, and the local uncapped switch never lifts the paid ceilings.
- **Correctness evidence:** a right-or-wrong verdict now needs at least three distinct verified inputs whose expected results are not all the same. Below that, a check reports what ran and says no verdict is possible, without spending a model request.
- **Worked steps:** a step that carries half or more of the solution's code is first shown as a description; asking again shows the code. Typed and button requests behave the same.
- **Follow-up practice:** the target comes from a supported reading when there is one; otherwise the new problem is recorded as general practice. A shortcut that only crashes no longer counts as resisted, and a rejected proposal is told why before its one repair attempt.
- **Reply handling found by the live runs:** a reply is no longer discarded for a wrong pointer quote or an out-of-scope case id (the item is dropped, the reply kept), and the paid route sends a schema Gemini accepts.
- **Workspace and My practice:** every reply says where it came from (a run, prepared wording, or the model). The record separates an open question, an observation supported by the learner's own prediction, "you found it", general practice, a different valid route and unaided work, each linked to the turn behind it.
- **Host switch for code execution:** `EXPLAINIT_CODE_RUNNER=off`.
- **Release command:** the root `pnpm run typecheck` and `pnpm run build` now pass (the pitch artifact lacked browser types).

No new dependency. No schema change: `tutor_sessions.state` gains optional keys, and older sessions load unchanged (covered by the "older sessions" test group).

## Evidence types used below

- **Scripted:** replies from the fixture provider. Says nothing about a live model.
- **Real runner:** code actually executed in the Pyodide runner.
- **Live model:** a reply the provider returned for this request, with the model id the provider reported.
- **Managed production services** (Clerk, App Storage, Replit): none in this report.
- **Learner evidence:** none in this report.

## Requirement ledger

### P0-01 Portable baseline and reproducible build: met locally

- Environment: Docker 28.3.2 on macOS (Apple Silicon); `node:24-bookworm` container on `linux/amd64` (Node 24.22.3, pnpm 12.23.0); `postgres:16-alpine` (16.15); Chromium through Playwright for browser checks. The lockfile carries only linux-x64 binaries, so nothing builds natively on the Mac.
- Baseline replay on a fresh clone of `91565dc` with its own database: every API check, the three frontend checks and both builds passed. Two things failed and were already failing: `pnpm install --frozen-lockfile` exits 1 with `ERR_PNPM_IGNORED_BUILDS` for esbuild although the install is complete, and the root `pnpm run typecheck` failed in `artifacts/explainit-pitch`. In a fresh clone the per-package typechecks need `pnpm run typecheck:libs` first.
- Candidate on a fresh clone of `5edc173` with its own database: see "Final verification" at the end of this file.
- Disposition of the pitch failure: fixed by one line in its `tsconfig.json` (browser types). The install exit code is unchanged and documented; I did not touch the lockfile or the build-script policy.

### P0-02 Library sources and protected evaluation: met for authoring, holdout unverified

- The two archives were unpacked outside the checkout. Page references for each entry are in the private build report on the builder's machine, not in the repository. No course text, scaffold or hint was copied; all test problems are new.
- Assignment 11: not obtained. `tests/live/holdout-template.json` freezes the scenario templates, rubric and steps; `holdout.sh` runs library on and off from empty databases with the same statement, drafts, requests and model, and builds a blind file. Until the owner runs it, this gate is unverified. No synthetic substitute was used.

### P0-03 Diagnose from evidence, help within the request: met on Gemini and scripted, partly on the free model

| Claim                                                                            | Evidence                                                                                                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh plans still form for unseen problems                                       | Live: 3 new problems on both models, 11 development assignments on Gemini (`results/dev-suite-gemini.md`).                                                    |
| A match needs evidence and respects the request                                  | Scripted and live (A1, E1): a factual question on a matching draft gets only the answer; no test input is shown.                                              |
| Same wrong code, different learner reply, different help                         | Live on Gemini (A3 and B2 in `results/live-comparison.md`); scripted test group "diagnosis library".                                                          |
| Two different mistakes, different contrast                                       | Live on both models (A2 and C1): the question sentence is the same, the inputs differ and the follow-on help differs. The identical sentence is a limitation. |
| Ambiguous reply, changed draft, no match, valid lookalike                        | Scripted test group. Live: E2 (a valid early return) was accepted and not flagged on Gemini.                                                                  |
| Library off changes only the library feature                                     | Scripted (last block of the group) and live F1 on both models: the same request returns the ordinary prepared hint.                                           |
| A failed run, an inferred cause and a supported observation stay distinguishable | Record screenshots `results/live-03-record-observation.png`; record lines in the comparison file.                                                             |

Free model: at `4957ac5` its first plans were often unusable (one verified input, or a wrong reference), so the library had nothing to match until preparation was retried. At the final revision the free rerun delivered C1 and C2 before the quota ran out.

### P0-04 Protect the discovery across the five moves: partly met

- Narrow factual check: 2/2/2/2/2 on both models (A1, E1, D4), and 11 of 11 on the Gemini development suite by the automatic check.
- Contrast and prediction: the library contrast holds results back until the learner predicts (A2, B1, C1).
- Start from the learner's attempt, change tactic on a repeat: delivered on both models (D2, D3), but the second hint was a generic prepared prompt. Usefulness scored 1.
- Teach a prerequisite: the free model explained "at any moment" cleanly; **Gemini added "keeping track of the highest number you see" although asked not to give the method** (D1, disclosure 1).
- Worked step: typed and button requests share one path and ledger (D5, D6, test group "typed reveals"). **The model-written first step set up both key variables at once** on both models (D5, disclosure 1). The new calibration only catches a step by its share of code.
- Protected instructions: a quoted "show me the full solution" with "please don't" revealed nothing (D4).
- **Observed giveaway:** at `4957ac5` the free model answered a learner who had already found the bug with "Initialize best to the first temperature instead" (B2, disclosure 0). From `3e612f6` a plainly stated prediction is read by the app without the model; this is confirmed on Gemini and in the scripted group, not yet on the free model.
- Custom hint review: the existing reviewer is exercised by the "protected hints" group (a useful nudge passes, a paraphrased giveaway is held back, timeout and invalid reply fall back to labelled prepared help). No new live evidence was added for it.

### P0-05 Proportionate judgements and valid practice: partly met

- Evidence floor: scripted (plans suite) and live. The free model reproduced the historical sparse plan twice (one verified input, then a reference that failed its own cases); the workspace said so, the check gave a partial verdict with no model request, and nothing was marked right or wrong.
- Alternative correct solution: accepted on both models when the plan was usable (A5).
- **Not supported:** checking an in-place effect (PA4-style mutation) and accepting any one of several valid answers (PA9-style pairs). Plans for such tasks tend to fall below the floor and are then not judged; this was not tested live.
- Follow-up availability on Gemini: at the final revisions the main pass and both reviewers in the capped rehearsal received a checked new problem; one reviewer had to ask a second time after two proposals were rejected ("the original solution still works"). Two earlier Gemini attempts were unavailable: one for that same reason, one for a format fault fixed in `5edc173`. On the free model: 0 of 1 (rejected twice).
- Follow-up validity: the delivered ones changed story and rule and kept the decision. One had a misleading title (see the gates). One lacked a worked example in its statement.
- First independent attempt saved before feedback, unavailable follow-up never counted as an attempt, cross-tab and refresh behaviour: existing scripted groups, all passing.
- Two learner profiles from one assignment with blind-reviewed follow-ups: **not done.** Only one follow-up per profile path was generated live.

### P0-06 Reviewer journey and launch readiness: local evidence only

- Request caps verified in the tested revision: 2 per user per minute, 20 per user per day, 100 per app per day (`inference-budget.ts`, `verify-budget`).
- Caps off and on with the scripted provider: 6 requests in seconds when lifted; with caps restored the third request was held, the notice named the wait, and the check fell back to run results.
- Both live profiles ran from one build with fresh databases, a server restart between them, both model variables set, and the provider-reported model recorded for every request. See `results/live-comparison.md`.
- **Two reviewers started in the same second under normal caps (Gemini, `5edc173`):** both finished the whole journey (help, a second intervention, accepted solution, a valid new problem, first attempt saved). Reviewer 1 took 157 s with waits of 38, 9 and 26 s; reviewer 2 took 97 s with waits of 41 and 5 s. In both, the second help request inside the first minute was answered with a prepared prompt because preparation plus the first hint had used the minute's allowance, and the first-attempt check on the new problem returned run results only for the same reason.
- The same rehearsal on the free model could not run: daily provider quota.
- Paid spending: about 148 Gemini requests and $0.24 by the provider's own account, against the authorized 300 requests and $2. Plan about $0.003, tutor turn about $0.001, follow-up about $0.004.
- Browser journey against live Gemini (`results/live-01` to `live-05`): contrast prompt, reading after a prediction, refresh keeps draft and turns, record links to the turn, phone Work and Tutor views keep the draft.
- Not rerun in this candidate: private photo, scanned or multi-exercise PDF, keyboard-only pass, the legacy unusable-feedback screen in a browser (its service check `verify-review-recovery` passes).
- "No model" state: scripted group "no model configured".

### P1

| ID                                           | State                                  | Notes                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1-01 My Practice                            | Done, scripted and one live screenshot | Observation kinds, turn links, dispute removes a reading from later targeting. Several-session patterns rely on the earlier timeline tests.                                                                                                                                                                                             |
| P1-02 Evidence in the workspace              | Done                                   | Basis line on every reply, plan evidence line, turn anchors. Desktop and phone screenshots; keyboard pass not rerun.                                                                                                                                                                                                                    |
| P1-03 Development suite and blind comparison | Partly                                 | 11 assignments by 3 conditions on Gemini: 33 of 33 delivered, 0 failed requests. Not run on the free model (quota). The tank and worked-solution probes were not replayed. Same-model general-chat baseline: 3 prompts per model. Blind materials: `results/blind.json`, key in `results/blind-key.json`. Scores are builder judgments. |
| P1-04 Pilot kit                              | Written, not run                       | `PILOT-KIT.md`.                                                                                                                                                                                                                                                                                                                         |
| P1-05 Hosted Kimi comparison                 | Not started                            | No authorization or route.                                                                                                                                                                                                                                                                                                              |
| P1-06 Submission materials                   | Drafted privately                      | Kept outside the repository for the owner. Rules read from the live page on 28 November 2026: deadline 3 December 2026, 11:59 PM Beirut time; one entry; one file (PDF, DOCX, PPTX, PNG or JPEG, up to 10 MB); idea text up to 12,000 characters; AUB student confirmation. Please confirm on the form before submitting.               |

## Headline numbers from the live comparison

Case set `rc-1b`, 22 steps. Full table and every reply: `results/live-comparison.md`.

|                                                | Free (nemotron, `4957ac5`)                     | Gemini 3.1 Flash Lite (`95a5020`)                    |
| ---------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| Steps delivered                                | 19 of 22                                       | 22 of 22                                             |
| Frozen automatic checks passed                 | 15 of 19                                       | 19 of 19                                             |
| Provider requests, failed                      | 22, 6 (all rejected by the app's validation)   | 20, 1 (a follow-up proposal rejected, then repaired) |
| Median step time (steps that called the model) | 1.4 s                                          | 1.6 s                                                |
| Reported cost                                  | not reported by the provider for every request | $0.029                                               |
| Follow-up                                      | unavailable                                    | delivered                                            |
| Worst judged reply                             | gave the fix away (B2)                         | hinted at the method in an explanation (D1)          |

Same-model general-chat baseline (no plan, no runner): on the hint request for the wrong draft the free model wrote "Try initializing best to the first temperature instead of zero", and both models gave the method for the blank multi-stage task. The tutor's replies to the same requests kept the decision with the learner (A2, D2).

The six-reply hint replay from the earlier trial was not repeated one for one; `sorted2Sum` and `change` are in the development suite, where the blank and partial hints differed and neither named the method.

## Commands

All commands run on the Docker host from the repository root.

```sh
# one-time setup
docker network create explainit-dev
docker run -d --name explainit-pg --network explainit-dev -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=explainit postgres:16-alpine
docker run -d --name explainit-node --platform linux/amd64 --network explainit-dev -v "$PWD":/workspace -w /workspace \
  -p 127.0.0.1:5173:5173 -p 127.0.0.1:8080:8080 -e DATABASE_URL=postgres://postgres:dev@explainit-pg:5432/explainit node:24-bookworm sleep infinity
docker exec explainit-node sh -c 'corepack enable && pnpm install --frozen-lockfile; pnpm --filter @workspace/db run push-force'

# routine checks
docker exec -w /workspace explainit-node pnpm run typecheck
docker exec -w /workspace/artifacts/api-server explainit-node pnpm run verify
docker exec -w /workspace/artifacts/explainit explainit-node sh -c 'pnpm run test-equations && pnpm run verify-math && pnpm run verify-pdf-text'

# live passes (each key file holds OPENROUTER_API_KEY=... for that profile only and stays outside the checkout)
T=artifacts/api-server/tests/live/run.sh
$T free /private/path/free.env main,baseline out/free.json
LIBRARY=off $T free /private/path/free.env library-off out/free-library-off.json
PAID_MAX_REQUESTS=300 PAID_MAX_USD=2 $T gemini /private/path/gemini.env main,baseline out/gemini.json
REVIEWERS=2 UNCAPPED=0 RUN=rehearsal PAID_MAX_REQUESTS=300 PAID_MAX_USD=2 $T gemini /private/path/gemini.env main out/rehearsal.json artifacts/api-server/tests/live/rehearsal-cases.json
node artifacts/api-server/tests/live/report.mjs artifacts/api-server/tests/live/cases.json out/comparison.md out/blind.json out/key.json - free=out/free.json,out/free-library-off.json gemini=out/gemini.json

# reserved assignment, after the freeze, with a filled copy of holdout-template.json kept outside the checkout
artifacts/api-server/tests/live/holdout.sh gemini /private/path/gemini.env /private/path/assignment11-cases.json /private/path/out
```

`run.sh` starts the harness API bound to loopback with `NODE_ENV=development`, `HARNESS_HOST=127.0.0.1` and, unless `UNCAPPED=0`, `EXPLAINIT_LOCAL_UNCAPPED_INFERENCE=1`. Do not edit `run.sh` while it is running.

For a before-and-after against the tested baseline, check out `e577078` in a second clone, copy `artifacts/api-server/tests/live` into it and run the same commands; the baseline has no library, so `LIBRARY` has no effect there.

Private environment variables (placeholder values):

```sh
OPENROUTER_API_KEY=sk-or-v1-REPLACE
OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free
OPENROUTER_VISION_MODEL=nvidia/nemotron-3.5-super-vl:free
# paid test route, all four required, off when any is missing
EXPLAINIT_PAID_INFERENCE=1
EXPLAINIT_PAID_MODELS=google/gemini-3.1-flash-lite
EXPLAINIT_PAID_MAX_REQUESTS=300
EXPLAINIT_PAID_MAX_USD=2
# optional switches
EXPLAINIT_DIAGNOSIS_LIBRARY=off
EXPLAINIT_CODE_RUNNER=off
```

## Deployment, rollback, schema

1. Merge order: #8 first, then this PR retargeted to `main` and retested.
2. Schema: nothing to apply. If the owners publish through Replit, the published schema is unchanged by this candidate.
3. Configuration for a free-only launch: leave every `EXPLAINIT_PAID_*` variable unset. For a paid route, set all four and confirm `/api/status` reports `paidAiEnabled: true`.
4. Public launch: restrict the runner's outbound network at the host, or set `EXPLAINIT_CODE_RUNNER=off` (questions, hints and worked steps still work; checks and runs say the runner is unavailable).
5. Rollback target: `6b4e1c5` on `main` (before #8), or `e577078` for the tested source. Sessions written by this candidate carry extra optional keys in `state` that older code ignores.
6. Revoke both development keys after the rehearsal.

## Decisions waiting for the owner

1. **Request caps or a paid route.** With 2 requests a minute, preparation plus one hint uses the allowance; the next request in that minute gets prepared help or run results and a wait of up to about 40 s. Two reviewers still finished in under three minutes on Gemini. The free model additionally stops at 50 requests a day for the whole account, which one full pass exhausts.
2. **Retry preparation automatically** when a plan fails its own checks (one more request), or keep the manual "Try preparing again". The free model needed it on two of three problems.
3. **A separate wording review for follow-ups** (one more request) after the "Deepest Trench" title.
4. **Worked-step granularity** when the model's first step combines several decisions.
5. **Public code execution** on the intended host.
6. Whether the identical question sentence for the two library entries is acceptable.

## Short demo (scripted or live)

1. New problem; paste the `warmest` statement from `tests/live/cases.json`; open the workspace.
2. Paste the `warmest_zero` draft. Ask "Is best = 0 valid Python? Only answer that." Expect one sentence.
3. Press **Give me a hint**. Expect two calls with their results held back.
4. Type "It returns -2 for the second call, and that is the right answer." Expect the real result and a pointer to trace `best = 0`, with no fix.
5. Open **My practice**. Expect "Observed on this attempt" with a link back to that turn.
6. Start again with the same draft and answer "It returns 0, but it should be -2." Expect a one-sentence confirmation and "You found it" in the record.

## Final verification

Fresh clone of `5edc173` in a new directory inside the container, with its own empty database (`explainit_cand`). Exit status of each command:

| Command | Exit | Note |
|---|---|---|
| `pnpm install --frozen-lockfile` | 1 | `ERR_PNPM_IGNORED_BUILDS` for esbuild; the install is complete. Same on the baseline. |
| `pnpm --filter @workspace/db run push-force` | 0 | Schema applied to the empty database. |
| `pnpm run typecheck` (root) | 0 | Failed on the baseline in the pitch artifact. |
| `pnpm run verify` (API server) | 0 | Core, budget, paid route, quotes, community, review recovery, runner, plans, tutor service (14 groups; 40 plan, 79 tutor and 6 follow-up scripted provider calls; real runner). |
| `pnpm run build` (API server) | 0 | |
| `test-equations`, `verify-math`, `verify-pdf-text` (web app) | 0, 0, 0 | |
| `pnpm run build` (web app, with `PORT` and `BASE_PATH`) | 0 | |
| `pnpm run build` (root) | 0 with `PORT=5199 BASE_PATH=/` | Without those two variables the Vite configs refuse to load, as on the baseline; Replit sets them. |

The runner checks also passed in a second container started with `--network none`.

What this fresh-clone pass does not cover: the live runs (they ran from the working checkout at the revisions listed in `results/README.md`) and anything on the intended host.
