# Public walkthrough during an authentication outage

Baseline: `269524b4ea5cb59f2c0e891b065eee7eb152ef8a` (main, including PR #1).

Reproduced the blank landing page by importing the unchanged baseline App into an ignored Vite entry and explicitly aborting Clerk browser requests. After 12 seconds the body was empty, the landing heading was absent, and three Clerk requests had been blocked. Screenshot: [before](before-blocked.png).

The fix renders the public landing page while auth is unresolved, retaining its component state across load/failure transitions. Only an authenticated session triggers the existing Explore redirect. Sign-in and join use Clerk's loaded/loading/failed states; loading shows a status, then offers retry after eight seconds. Retry reloads the current auth URL to restart Clerk. If Clerk subsequently loads, its normal form replaces the fallback. Protected routes retain their signed-in guards. API source and authentication middleware are unchanged.

## Passed

- `PORT=22646 BASE_PATH=/ pnpm --filter @workspace/explainit run build` (Node 24, pnpm 10.32.1). Existing sourcemap and large-chunk warnings remain.
- `pnpm --filter @workspace/explainit run typecheck`.
- Full production frontend, **not an isolated landing component**: Chromium at 1440×900, touch/mobile emulation at 390×844 and 320×740, with all Clerk requests aborted using Playwright routing. Each viewport passed all three example stages, feedback visibility, selected-button state, keyboard activation, no horizontal overflow, selected stage retained after SDK failure, sign-in/join fallback, a fresh Clerk request on retry, and return to the example.
- Direct `/explore`, `/contributions`, `/submit`, `/leaderboard`, `/problems/test-private` visits with Clerk blocked did not mount authenticated content or request private API data.
- Local API: `/api/healthz` returned 200; unauthenticated `GET /api/problems` and `POST /api/images` returned 401. No API authentication was bypassed or mocked.
- Screenshots inspected: [desktop](desktop-walkthrough.png), [mobile](mobile-walkthrough.png), [auth fallback](mobile-sign-in-unavailable.png).

Raw browser results: [results.json](results.json).

## Blocked / not claimed

Normal Clerk sign-in and a real signed-in Explore redirect could not be exercised: the environment proxy denies `creative-gar-1677.clerk.accounts.dev` (CONNECT 403). The redirect condition remains guarded by Clerk's `isLoaded && isSignedIn`; this is source-reviewed, not live session evidence. Google Fonts are also denied, so screenshots use fallback fonts. Mobile checks use Chromium device emulation, not physical phones. The Clerk SDK still emits its expected script-loading error when deliberately blocked; public content remains usable.

## Repeat the browser regression

Install Playwright separately if needed; it is not added as a project dependency. Build and serve the frontend with the normal development Clerk publishable key configured:

```sh
PORT=22646 BASE_PATH=/ pnpm --filter @workspace/explainit run build
PORT=22646 BASE_PATH=/ pnpm --filter @workspace/explainit run serve
# In another shell, from the repository root:
PLAYWRIGHT_MODULE=/absolute/path/to/playwright-core \
CHROMIUM_PATH=/usr/bin/chromium \
TEST_OUTPUT_DIR=/tmp/explainit-browser-results \
node artifacts/explainit/tests/public-walkthrough.cjs
```

`PLAYWRIGHT_MODULE` may be omitted when `playwright` is resolvable by Node. These checks deliberately block auth and never use a learner account or live AI.
