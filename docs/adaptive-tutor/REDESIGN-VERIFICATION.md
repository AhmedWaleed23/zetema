# Tutor redesign: what was built and what was verified

The initial build used a scripted provider and a real Python runner. On November 25, a separate local trial exercised the ordinary web pages against real OpenRouter inference. One complete browser journey passed. Another exercise failed at follow-up generation.

Branch `feat/tutor-redesign`, started from `390cb2d` on `adaptive-tutor-build`.

## What changed

- **One tutor, prepared at intake.** Opening a workspace starts a model call that drafts a private teaching plan for that exact wording (task summary, constraints, reference, an independent second implementation, test cases, concept, footholds, worked steps, reasoning decisions). The server then runs the reference and the second implementation against every case. A case grades student work only when both agree with its expected value. There is no "prepare" button and no seeded rule decides anything; the old rule engine is removed.
- **A real Python runner.** Student and model-written code runs in Pyodide inside a separate Node process with the Node permission system, an empty environment, a memory cap, a step limit and a wall-clock kill. It reports return value, printed output, exception and termination separately, a line-by-line trace, and step counts on growing inputs.
- **One turn pipeline for buttons and typed requests.** Each turn gives the model the student's request, selection, draft, earlier turns and the run evidence. The model proposes one move; the server checks it against the request scope and the evidence before anything is shown. Results of running code are stamped by the server, never taken from the model.
- **Workspace.** Draft on the left, tutor on the right, Work and Tutor views on a phone. Selecting a line or phrase carries it into the question. Run and Check sit under the editor. The three-mode chooser is gone.
- **Independent practice and record.** A generated new problem ships with its own plan and is rejected unless it passes executable checks. The first attempt is saved before it is evaluated. The record states what happened, with the tutor's readings marked as readings.

New dependency: `pyodide` 314.0.8 in the API server (approved). New table: `tutor_plans` (additive; production schema is applied by the owners through Replit Publish).

## Launch

Needs Docker; the lockfile only carries linux-x64 binaries. Verified from a fresh clone in a new container on 2026-11-25.

```sh
docker network create explainit-dev
docker run -d --name explainit-pg --network explainit-dev -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=explainit postgres:16-alpine
docker run -d --name explainit-node --platform linux/amd64 --network explainit-dev -v "$PWD":/workspace -w /workspace \
  -p 127.0.0.1:5173:5173 -p 127.0.0.1:8080:8080 -e DATABASE_URL=postgres://postgres:dev@explainit-pg:5432/explainit node:24-bookworm sleep infinity
docker exec explainit-node sh -c 'corepack enable && pnpm install; pnpm --filter @workspace/db run push-force'
```

`pnpm install` prints `ERR_PNPM_IGNORED_BUILDS` for esbuild under pnpm 12; the install is complete (same on the base branch).

Scripted demo (no key needed):

```sh
docker exec -d -w /workspace/artifacts/api-server -e HARNESS_PROVIDER=fixture -e NODE_ENV=development explainit-node pnpm run e2e-server
docker exec -d -w /workspace/artifacts/explainit explainit-node pnpm run e2e-web
```

Live tutor: put `OPENROUTER_API_KEY=...` in a file outside the repository and start the API with `HARNESS_PROVIDER=none` instead:

```sh
docker exec -d -w /workspace/artifacts/api-server --env-file /path/to/dev.env -e HARNESS_PROVIDER=none -e NODE_ENV=development \
  -e OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free explainit-node pnpm run e2e-server
```

Open http://127.0.0.1:5173/sign-in and enter any test name. Ready when `curl -s -b e2e_user=x http://127.0.0.1:5173/api/status` returns JSON.

**Scripted or live?** The Tutor heading in the workspace says "scripted demo replies, not a live model", "model not configured", or the model id. The scripted provider only knows the exercises in `artifacts/api-server/tests/fixtures/exercises.ts`; any other problem shows "could not prepare".

On Replit the app runs through the managed workflows with real Clerk and App Storage. Those paths were not exercised here. On Windows use Docker Desktop with the same commands.

## Five-minute trial

1. Home, **New problem**. Upload `docs/adaptive-tutor/sample-assignment.pdf` (pick question 1 or 2), or paste your own assignment when a live key is configured. **Open workspace**.
2. Before writing anything, ask what a word in the task means. Expect a plain explanation, no method.
3. Write a flawed attempt. Click a line, **Ask about line N**, and ask only whether it is valid Python. Expect one sentence.
4. **Run** on an input, then **Check my attempt**. Expect the run result under the editor and, in the tutor column, how many checked inputs matched with one mismatch shown.
5. Ask for "one hint, no code". Then repair your code and check again. Any correct method should be accepted.
6. **Try a new problem**, submit a first answer without help, then open **My practice**.

## Live check to run where a key exists

```sh
pnpm --filter @workspace/api-server run verify-live-tutor
```

This command tests one service-level journey. It exits unsuccessfully if the plan lacks three checked inputs, the alternative solution is rejected, the follow-up cannot be checked, or the first unaided submission is missing from the practice record. It also requires successful model requests for preparation, tutoring and follow-up generation. The follow-up submission deliberately reuses the original answer to test recordkeeping. Browser behavior, transfer quality and help quality require separate inspection.

## Live trial on November 25

The trial used synthetic assignments, an isolated database and the local sign-in harness. The named free Nvidia endpoint supplied model replies. The default free router and a separate free Gemma endpoint returned upstream throttling during preparation. The trial left production settings alone.

| Exercise | What the student experienced |
| --- | --- |
| Longest increasing stretch | Initially the model flattened its Python and the app could verify zero cases. After the source-format change the same problem had eight checked inputs. The tutor defined “contiguous” on an empty draft, answered a syntax-only question, showed a mismatch on the flawed attempt and accepted a different correct solution on all eight inputs. |
| Mobile follow-up | The learner received a decreasing-rainfall exercise. An independently written first answer was accepted. Refreshing the workspace and opening My practice showed that the first submission preceded any help. The variant changed the comparison but retained a similar problem structure, so this is a modest transfer test. |
| Run-length encoding | The live service prepared seven checked cases, answered the novice and syntax questions, identified the missing final group, gave a no-code hint and accepted the alternative solution. Generation failed to deliver a checked follow-up. The recorded rejection included a variant that the original solution still solved. The strengthened test exited unsuccessfully. |
| Minimum rate before a deadline | The browser imported a real text PDF. Before the correction the tutor repeated the syntax answer after the student changed the question. On replay it answered the boundary question and the revised schema allowed preparation to finish with six checked inputs. |
| Validate a dependency order | Syntax-only help worked. An early hint supplied much of the repair. A subsequent generated plan showed “ready” with just one checked case. Breadth of test coverage and the size of a useful hint still need review. |

A controlled regression fed both versions of the service checker the same incorrect rejection. The original exited successfully and the revised checker failed on the verdict. The scripted browser also exercised a different correct solution to a binary-search exercise and a saved mobile first attempt. None of these synthetic sessions measures student learning or verifies production registration.

## Measurements (scripted model, amd64 emulation on Apple Silicon)

| What                                           | Observed                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan check by the runner after the model reply | 2.5 to 5.1 s for 8 to 10 cases plus scaling                                                                                                                                                                                                                       |
| Runner cold start / warm single run            | about 2.6 s / under 0.5 s                                                                                                                                                                                                                                         |
| Upload to editable workspace                   | under 1 s; plan status visible beside the title until ready                                                                                                                                                                                                       |
| Ordinary request limits                        | Preparation plus the first question use the whole 2-per-minute allowance. The next question within the minute was refused with a wait of about 20 s; the turn kept its text and offered Retry with a countdown. A check under the cap still reported run results. |

The last row is the main usability cost of the current policy: a "question, why, hint" sequence right after upload cannot complete inside a minute. Run, steps and the editor are unaffected. Changing the cap is an owner decision.

## Acceptance cases

Evidence types: **exec** real code execution; **svc** service test with scripted model (`verify-tutor`); **unit** `verify-tutor-plans` / `verify-runner`; **ui** replay through the real pages in the harness with the scripted model; **blocked** needs something unavailable here.

| ID                 | Result           | Evidence                                                                                                                                                         |
| ------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01                | pass             | svc, ui: one plan call per version, nothing private in the response                                                                                              |
| A02                | pass             | ui: photo with scripted transcription, corrected wording used by the check                                                                                       |
| A03                | pass             | ui: real pdf.js extraction, second question selected with its constraint, no text from the first                                                                 |
| A04                | partial          | ui: unreadable PDF gives a paste or photo path. The scanned-page path was not replayed this round (unchanged since PR #3)                                        |
| A05                | pass             | svc, ui: one question shown, no verdict until answered, new version after the answer                                                                             |
| A06                | pass             | svc                                                                                                                                                              |
| A07                | pass             | svc: double submit and reload give one plan; an interrupted run becomes retryable (interruption simulated by editing the row, not by killing the process)        |
| A08                | pass             | svc: slow plan for the old wording cannot replace the corrected one                                                                                              |
| A09                | pass             | unit, exec                                                                                                                                                       |
| A10                | pass             | svc on the response payload; ui on the rendered DOM. The accessibility tree was not inspected separately                                                         |
| B01                | pass             | ui                                                                                                                                                               |
| B02                | pass             | ui: phrase and line. A line is reachable by keyboard; a phrase in the assignment needs pointer or touch selection                                                |
| B03, B04           | pass             | svc, ui                                                                                                                                                          |
| B05, B06           | pass             | svc                                                                                                                                                              |
| B07                | pass             | ui: indent, outdent, multiline paste, undo, redo, reload, Python and plain text                                                                                  |
| B08                | pass             | ui: 1280, 390, and 640 by 400 as a 200% zoom equivalent; keyboard order with no trap; contrast of rendered text 4.6:1 or better. Only the light theme is shipped |
| B09                | pass             | ui: `r08`, `r12`                                                                                                                                                 |
| B10                | pass             | ui: `r03`, `r09`                                                                                                                                                 |
| B11                | pass             | ui: `r14`                                                                                                                                                        |
| B12                | pass             | svc, ui                                                                                                                                                          |
| B13                | pass (simulated) | ui at phone size in a desktop browser; a shorter viewport stood in for the on-screen keyboard                                                                    |
| B14                | pass             | ui: `r01`, resume from home                                                                                                                                      |
| C01                | pass (scripted)  | svc, ui                                                                                                                                                          |
| C02, C03, C05, C10 | pass (scripted)  | svc. C05 covers the matching-signature half only                                                                                                                 |
| C04                | not run          | needs a model that reasons about two causes; the server only guarantees it cannot ask twice in a row                                                             |
| C06, C07, C08      | pass             | svc, ui                                                                                                                                                          |
| C09                | partial          | exec for a different correct implementation and an incomplete fragment; a prose algorithm needs the live model                                                   |
| C11                | pass             | unit: replies that contradict the run, invent an output, restate a hidden step or carry reference code are withheld                                              |
| C12                | not run          | needs the live model                                                                                                                                             |
| D01 to D07         | pass             | exec, with expectations derived by hand. The wording of the tutor's diagnosis is scripted                                                                        |
| D08                | pass             | unit, svc: outputs, measured limits and verdict are separate fields                                                                                              |
| D09, D10           | pass             | exec                                                                                                                                                             |
| E01                | blocked          | the target decision is selected and sent, but two different generated problems need the live model                                                               |
| E02 to E06, E08    | pass             | unit, svc, ui                                                                                                                                                    |
| E07                | partial          | svc: dispute with recheck. The cross-problem pattern lines need three comparable sessions and were not exercised                                                 |
| F01                | pass             | svc: provider throttle, transport failure and app cap. A provider timeout was not produced separately                                                            |
| F02, F03, F05, F07 | pass             | svc                                                                                                                                                              |
| F04                | pass             | svc, ui: `ws` conflict panel                                                                                                                                     |
| F06                | pass (simulated) | svc: interruption simulated in the database                                                                                                                      |
| F08                | partial          | `verify-review-recovery` passes and the page renders; publish was not replayed in the browser this round                                                         |
| F09                | blocked          | signed-out landing loads in the harness. Registration needs an authorized test identity                                                                          |
| F10                | pass             | ui                                                                                                                                                               |
| F11                | pass             | log inspection: stage, classification, timings, case counts; no student text                                                                                     |
| F12                | pass             | clean clone in a fresh container reached the pages, a plan and a real run; production builds pass and the built API ran the runner                               |
| G01 to G05         | mixed            | The live-trial section records the completed browser journey, repeat trials, grading evidence and follow-up failure. |

Counts: 58 pass, 4 partial, 2 not run, 7 blocked, 0 fail, out of 71. Passes that rest on scripted model replies or on a simulation are marked as such in the table.

The three sample exercises (boundary search, staircase, campus map) and the held-out ones (pair sum, three-way merge, a debugging task, C++ division, an ambiguous task) are all authored fixtures. None is evidence about a live model. The run-length problem in the live check was written after the implementation and has never been run.

Old cases 01 to 21 from PR #3: the mode cases are replaced by B03, B04, B06 and C01; scoped help by C01, C05, C06; follow-up and record by E02 to E08; legacy review and isolation by F05, F07, F08. Case 21 (registration) stays blocked.

## The product question

- **Narrow help respected:** "Is this line valid Python? Please just tell me that." got "Yes. That is valid Python." with no case or strategy, on code that fails five checked inputs (`r06`). Scripted reply; the server-side rule that a direct answer cannot carry a test case is real.
- **Technique changed on the student's response:** after "stuck" then "idk what you mean" the reply moved to a smaller concrete task. Scripted only.
- **Same reasoning, new setting:** after the boundary problem, a monotone pass/fail problem opened with no named connection, and the first attempt was recorded before feedback. The problem text is an authored fixture; the validation that admitted it is real.

The live trial found variation in how much help the model gave, how thoroughly it checked an assignment and whether it produced a suitable follow-up. The request cap can also interrupt a quick exchange after upload.

## Known limits

- The runner blocks files, subprocesses, workers and the JavaScript bridge. Node 24's permission system does not block outbound network, so a full sandbox escape could make requests from the API host. Restrict egress at the host for production.
- Reply validation uses heuristics for "restates a hidden step" and "claims an output". They can miss a paraphrase or reject a harmless sentence; a rejected reply falls back to run results or a retry.
- A session left open in a tab from the earlier build gets a "reload" message on its next action.
- Still failing before this work: `explainit-pitch` typecheck, so root `pnpm run typecheck` exits non-zero.
