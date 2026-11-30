# Python shipping package (prototype)

What is here:

- [ACCEPTANCE-REPORT.md](ACCEPTANCE-REPORT.md): verdict, open blockers, fixture and live results.
- [POOLS.md](POOLS.md) and `draw.py`: the question pools and the seeded draw used for the live test.
- `evidence/`: screenshots from the live sessions (shareable exercises only).
- The app changes themselves are the commits on `review/python-shipping` after `d34e570`.

No course text, key, learner export or reference answer is in the repository.

## Set up on a Mac

Docker Desktop is the only requirement. The lockfile targets linux-x64, so everything runs in an amd64 container. From the repository root:

```sh
docker network create explainit-dev
docker run -d --name explainit-pg --network explainit-dev -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=explainit postgres:16-alpine
docker run -d --name explainit-node --platform linux/amd64 --network explainit-dev -v "$PWD":/workspace -w /workspace \
  -p 127.0.0.1:5173:5173 -p 127.0.0.1:8080:8080 -e DATABASE_URL=postgres://postgres:dev@explainit-pg:5432/explainit node:24-bookworm sleep infinity
docker exec explainit-node sh -c 'corepack enable && pnpm install --frozen-lockfile; pnpm --filter @workspace/db run push-force'
```

`pnpm install --frozen-lockfile` prints `ERR_PNPM_IGNORED_BUILDS` for esbuild and exits non-zero; the install is complete. Keep the Mac awake during long runs (`caffeinate -i`), or container jobs stall.

## Check the build

```sh
docker exec -w /workspace explainit-node pnpm run typecheck
docker exec -w /workspace/artifacts/api-server explainit-node pnpm run verify
```

Run these one at a time. Overlapping runs of the Python runner have produced false failures.

## Launch

```sh
S=artifacts/api-server/tests/live/serve.sh

# scripted replies, no key needed
$S fixture -

# live model, real request limits (2 a minute and 20 a day per learner, 100 a day for the app)
RUN=mine PAID_MAX_REQUESTS=100 PAID_MAX_USD=0.5 $S gemini /private/path/gemini.env

# live model, limits lifted for a demo
RUN=demo UNCAPPED=1 PAID_MAX_REQUESTS=100 PAID_MAX_USD=0.5 $S gemini /private/path/gemini.env

# stop
$S fixture - stop
```

The env file holds `OPENROUTER_API_KEY=...` for that profile only and stays outside the checkout. `PAID_MAX_REQUESTS` and `PAID_MAX_USD` are the owner's ceilings; the app refuses to send a paid request beyond them. The script prints the commit it is serving. Open <http://127.0.0.1:5173/sign-in>, enter any test name made of letters, digits, `-` or `_`, then **New problem**, paste a problem and choose **Open workspace**.

This harness uses a cookie identity and in-memory image storage. It is not the hosted app and must not be exposed publicly.

## 90-second demo outline

Use the demo profile and the warm-spell exercise below; it is original and shareable. Every step matches what was observed in the live run.

> Write longest_warm_spell(readings, threshold) that returns the length of the longest run of consecutive readings strictly above threshold. A reading equal to or below the threshold interrupts the run. An empty list returns 0. Example: longest_warm_spell([21, 25, 19, 24, 26, 27], 20) returns 3.

| Time | Do                                                                               | Say                                                                                                                                         |
| ---- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00 | Paste the problem, **Open workspace**.                                           | "A student brings their own assignment. In a few seconds the app has prepared checks by running two separate solutions against each other." |
| 0:10 | Paste a draft that counts every reading above the threshold.                     | "This is a common first attempt."                                                                                                           |
| 0:20 | Type "Can you give me a small input to trace?"                                   | "The student asks in their own words and gets one concrete input and a question about it. The tutor does not say what to change."           |
| 0:35 | **Check my attempt**.                                                            | "The check is a real run: 5 of 7 inputs match, and it shows one that does not."                                                             |
| 0:45 | Fix the draft so the count starts over at an interruption, **Check my attempt**. | "All 7 match, so it is accepted. That decision comes from the run, not from the model's opinion."                                           |
| 0:55 | **Try a new problem**.                                                           | "The app writes a new problem that needs the same idea in a different setting, and checks it before showing it."                            |
| 1:10 | Write an answer, **Check my attempt** without asking for help.                   | "The first attempt is recorded before any help."                                                                                            |
| 1:20 | Open **My practice**.                                                            | "The record says what was observed: first attempt before any help, and which help came later. It is an observation, not a grade."           |

Say plainly that this is a prototype: programs that read typed input are not checked yet, and a generated check can miss a rule.

Numbers such as the count of verified inputs can differ slightly between runs, because the model prepares the checks each time.
